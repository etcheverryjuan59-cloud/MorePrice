import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { decimal, SaleError, units, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';
import { receiveInventory } from './purchases.ts';

type Existing = { productId: string; quantity: string };
type Addition = { sku: string; name: string; unitPrice: string; quantity: string };

// El catálogo físico es global. Una alta de prueba no debe reservar un código
// comercial ni asociar al evento un producto de otro organizador.
export function eventSku(event: string, sku: string) {
  return '~' + event.toLowerCase() + ':' + sku;
}

export function visibleSku(event: string, sku: string) {
  const prefix = eventSku(event, '');
  return sku?.slice(0, prefix.length).toLowerCase() === prefix ? sku.slice(prefix.length) : sku;
}

const canonical = (sku: string) => sku.normalize('NFC').trim().replace(/\s+/gu, ' ').toUpperCase();

function parseBatch(body: Record<string, unknown>) {
  if (Object.keys(body).length !== 1 || !Array.isArray(body.items) || !body.items.length || body.items.length > 200) {
    throw new SaleError(400, 'La importación debe tener entre 1 y 200 productos');
  }
  const existing: Existing[] = [];
  const additions: Addition[] = [];
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const item of body.items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new SaleError(400, 'Fila inválida');
    const quantity = decimal(units(item.quantity, 3), 3);
    if (quantity === '0.000') throw new SaleError(400, 'Las cantidades deben ser positivas');
    if (Object.hasOwn(item, 'productId')) {
      if (Object.keys(item).length !== 2) throw new SaleError(400, 'Para reponer solo se admite producto y cantidad');
      const productId = uuid(item.productId);
      if (ids.has(productId)) throw new SaleError(400, 'Hay productos repetidos en la importación');
      ids.add(productId);
      existing.push({ productId, quantity });
    } else {
      if (Object.keys(item).length !== 4 || typeof item.sku !== 'string' || typeof item.name !== 'string' ||
          /\p{C}/u.test(item.sku) || /\p{C}/u.test(item.name)) throw new SaleError(400, 'Datos de producto inválidos');
      const sku = canonical(item.sku);
      if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,59}$/u.test(sku)) {
        throw new SaleError(400, 'Código inválido. Usá hasta 60 caracteres y empezá con una letra o un número');
      }
      if (codes.has(sku)) throw new SaleError(400, 'Hay códigos repetidos en la importación');
      codes.add(sku);
      const name = item.name.normalize('NFC').trim();
      if (!name || [...name].length > 200 || /^[=+@-]/.test(name)) {
        throw new SaleError(400, 'Descripción de producto inválida');
      }
      const cents = units(item.unitPrice, 2);
      if (!cents || cents >= 10n ** 16n) throw new SaleError(400, 'Revisá el precio de venta del producto nuevo');
      additions.push({ sku, name, quantity, unitPrice: decimal(cents, 2) });
    }
  }
  existing.sort((a, b) => a.productId < b.productId ? -1 : 1);
  additions.sort((a, b) => a.sku < b.sku ? -1 : 1);
  return { existing, additions };
}

async function addProducts(db: DatabaseClient, event: string, additions: Addition[]) {
  if (!additions.length) return [];
  // También se rechazan códigos inactivos y códigos originales sin prefijo.
  const { rows } = await db.query(`
    SELECT p.sku FROM more_price.event_products ep JOIN more_price.products p ON p.id=ep.product_id
    WHERE ep.event_id=$1 AND p.sku IS NOT NULL`, [event]);
  const used = new Set(rows.map(p => canonical(visibleSku(event, String(p.sku)))));
  if (additions.some(p => used.has(p.sku))) {
    throw new SaleError(409, 'El código ya existe en el evento. Volvé a validar la planilla');
  }
  const pending = additions.map(p => ({ ...p, sku: eventSku(event, p.sku) }));
  // La restricción UNIQUE resuelve dos altas concurrentes del mismo código.
  // Ante cualquier colisión se revierte el lote entero, incluidas las altas.
  const inserted = await db.query(`
    INSERT INTO more_price.products (sku,name,tax_rate)
    SELECT sku,name,22 FROM jsonb_to_recordset($1::jsonb) AS incoming(sku text,name text)
    ORDER BY sku ON CONFLICT (sku) DO NOTHING RETURNING id,sku`, [JSON.stringify(pending)]);
  if (inserted.rows.length !== pending.length) throw new SaleError(409, 'Código ocupado. Volvé a validar la planilla');
  const ids = new Map(inserted.rows.map(p => [String(p.sku), String(p.id)]));
  const created = additions.map(p => ({ ...p, productId: ids.get(eventSku(event, p.sku))! }));
  await db.query(`
    INSERT INTO more_price.event_products (event_id,product_id,sale_price,currency)
    SELECT $1,"productId","unitPrice",'UYU'
    FROM jsonb_to_recordset($2::jsonb) AS added("productId" uuid,"unitPrice" numeric)`, [event, JSON.stringify(created)]);
  return created;
}

async function importBatch(pool: DatabasePool, event: string, actor: string, key: string, body: Record<string, unknown>) {
  const { existing, additions } = parseBatch(body);
  const count = existing.length + additions.length;
  const created = additions.length;
  const fingerprint = createHash('sha256').update(JSON.stringify([
    'stock-import-v1', event, actor, existing, additions,
  ])).digest();
  const preview = process.env.VERCEL_ENV === 'preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT === event;
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const { rows: [permission] } = await db.query(`
      SELECT e.status FROM more_price.events e JOIN more_price.event_users eu ON eu.event_id=e.id
      JOIN more_price.users u ON u.id=eu.user_id
      WHERE e.id=$1 AND e.code='TUKI-BEBIDAS-V1' AND u.id=$2 AND u.status='ACTIVE'
        AND (eu.role='ADMIN' OR ($3::boolean AND eu.role='OPERATOR'))
      FOR SHARE OF e,eu,u`, [event, actor, preview]);
    if (!permission) throw new SaleError(403, 'Sin permiso para importar productos en este evento');
    const reason = 'Importación de stock · ' + count + (count === 1 ? ' producto' : ' productos');
    const reserved = await db.query(`
      INSERT INTO more_price.operations (event_id,user_id,type,status,source,idempotency_key,request_fingerprint,reason)
      VALUES ($1,$2,'STOCK_IMPORT','CONFIRMED','IMPORT',$3,$4,$5)
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`, [event, actor, key, fingerprint, reason]);
    let operationId: string;
    if (!reserved.rows.length) {
      const prior = await db.query(`
        SELECT id FROM more_price.operations
        WHERE event_id=$1 AND user_id=$2 AND idempotency_key=$3 AND request_fingerprint=$4
          AND type='STOCK_IMPORT' AND status='CONFIRMED'`, [event, actor, key, fingerprint]);
      if (!prior.rows.length) throw new SaleError(409, 'La clave ya está asociada a otra operación');
      operationId = String(prior.rows[0].id);
    } else {
      if (permission.status !== 'ACTIVE') throw new SaleError(409, 'El evento no admite importaciones');
      operationId = String(reserved.rows[0].id);
      const added = await addProducts(db, event, additions);
      const items = [...existing, ...added];
      await receiveInventory(db, event, actor, operationId, items, 'STOCK_IMPORT', reason);
      await db.query(`
        INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,$2,'STOCK_IMPORT','operation',$3,$4::jsonb)`,
        [event, actor, operationId, JSON.stringify({ count, created, items })]);
    }
    await db.query('COMMIT');
    return { operationId, count, created };
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la importación'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createBatchImportHandler(options: {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
}) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        throw new SaleError(405, 'Método no permitido');
      }
      const actor = await options.authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const event = uuid((request.url ?? '').split('/')[2]);
      const body = await readBody(request, 512 * 1024);
      reply(response, 200, await importBatch(options.pool, event, actor, keys[0], body));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, { error: error.message });
      } else {
        options.onError?.(error);
        reply(response, 500, { error: 'No se pudo confirmar la importación' });
      }
    }
  };
}
