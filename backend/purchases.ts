import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, decimal, units, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

// La caja admite numeric(18,4). Los importes de compra se calculan en centésimos.
const moneyLimit = 10n ** 16n;

function purchaseData(body: Record<string, unknown>) {
  const { supplierId, payment, accountId, items } = body;
  if (typeof supplierId !== 'string' || (payment !== 'CASH' && payment !== 'TRANSFER')) {
    throw new SaleError(400, 'Indicá el proveedor y la forma de pago');
  }
  if (payment === 'CASH' && typeof accountId !== 'string') throw new SaleError(400, 'Elegí una caja');
  if (payment === 'TRANSFER' && accountId != null) throw new SaleError(400, 'La transferencia no usa caja');
  if (!Array.isArray(items) || !items.length || items.length > 250) {
    throw new SaleError(400, 'La compra debe incluir entre 1 y 250 productos');
  }
  const selected = new Set<string>();
  let total = 0n;
  const lines = items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new SaleError(400, 'Artículo inválido');
    const productId = uuid(item.productId);
    if (selected.has(productId)) throw new SaleError(400, 'Hay productos repetidos en la compra');
    selected.add(productId);
    const quantity = units(item.quantity, 3);
    const cost = units(item.unitCost, 2);
    // Redondear cada renglón antes de sumar, sin usar aritmética de punto flotante.
    const amount = (quantity * cost + 500n) / 1000n;
    if (!amount || cost >= moneyLimit) throw new SaleError(400, 'Revisá la cantidad y el costo unitario');
    total += amount;
    if (total >= moneyLimit) throw new SaleError(400, 'La compra supera el máximo permitido');
    return { productId, quantity: decimal(quantity, 3), unitCost: decimal(cost, 2), total: decimal(amount, 2) };
  });
  lines.sort((a, b) => a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0);
  return {
    supplierId: uuid(supplierId), payment, accountId: typeof accountId === 'string' ? uuid(accountId) : null,
    items: lines, total: decimal(total, 2),
  };
}

// El llamador debe mantener abierta la transacción y revertir el lote entero ante un error.
export async function receiveInventory(
  db: DatabaseClient, event: string, actor: string, operationId: string,
  items: { productId: string; quantity: string }[], type: 'PURCHASE' | 'STOCK_IMPORT', reason: string,
) {
  if (!items.length || items.some(item => units(item.quantity, 3) === 0n)) {
    throw new SaleError(400, 'Indicá cantidades positivas para el ingreso de stock');
  }
  const ids = items.map(item => item.productId);
  const catalog = await db.query(`
    SELECT ep.product_id FROM more_price.event_products ep
    JOIN more_price.products p ON p.id=ep.product_id
    WHERE ep.event_id=$1 AND ep.product_id=ANY($2::uuid[])
      AND ep.status='ACTIVE' AND p.status='ACTIVE' AND ep.currency='UYU'
    ORDER BY ep.product_id FOR SHARE OF ep,p`, [event, ids]);
  if (catalog.rows.length !== ids.length) throw new SaleError(409, 'Revisá los productos activos del evento y su moneda');
  await db.query(`
    INSERT INTO more_price.inventory_states (event_id,product_id)
    SELECT $1,id FROM unnest($2::uuid[]) AS product(id) ORDER BY id
    ON CONFLICT (event_id,product_id) DO NOTHING`, [event, ids]);

  // Mismo orden de bloqueo que las ventas: productos por UUID, después la caja.
  const updated = await db.query(`
    WITH locked AS (
      SELECT s.product_id,s.quantity,s.version,s.last_movement_id,line.delta
      FROM more_price.inventory_states s
      JOIN unnest($2::uuid[], $3::numeric[]) AS line(product_id,delta) ON line.product_id=s.product_id
      WHERE s.event_id=$1 ORDER BY s.product_id FOR UPDATE OF s
    ), movements AS (
      INSERT INTO more_price.inventory_movements
        (event_id,operation_id,user_id,product_id,type,quantity_delta,quantity_before,quantity_after,
         sequence,previous_movement_id,effective_at,reason)
      SELECT $1,$4,$5,product_id,$6,delta,quantity,quantity+delta,version+1,last_movement_id,now(),$7
      FROM locked WHERE delta>0 AND quantity+delta<1000000000000000
      RETURNING id,product_id,quantity_after,sequence
    )
    UPDATE more_price.inventory_states s
    SET quantity=m.quantity_after,version=m.sequence,last_movement_id=m.id
    FROM movements m WHERE s.event_id=$1 AND s.product_id=m.product_id
    RETURNING s.product_id`, [event, ids, items.map(item => item.quantity), operationId, actor, type, reason]);
  if (updated.rows.length !== ids.length) throw new SaleError(409, 'El stock resultante está fuera del rango permitido');
}

async function payCash(
  db: DatabaseClient, event: string, actor: string, operationId: string, accountId: string, total: string, reason: string,
) {
  const {rows: [cash]} = await db.query(`
    SELECT s.balance,s.version,s.last_movement_id FROM more_price.financial_states s
    JOIN more_price.accounts a ON a.id=s.account_id AND a.event_id=s.event_id
    WHERE s.event_id=$1 AND s.account_id=$2 AND a.status='ACTIVE' AND a.type='CASH' AND a.currency='UYU'
    FOR UPDATE OF s FOR SHARE OF a`, [event, accountId]);
  if (!cash) throw new SaleError(409, 'La caja no está disponible para este evento en UYU');
  if (String(cash.balance).startsWith('-') || units(String(cash.balance), 4) < units(total, 4)) {
    throw new SaleError(409, 'Saldo insuficiente en caja para pagar la compra');
  }
  const updated = await db.query(`
    WITH movement AS (
      INSERT INTO more_price.financial_movements
        (operation_id,event_id,account_id,user_id,type,amount_delta,balance_before,balance_after,
         sequence,previous_movement_id,effective_at,reason)
      VALUES ($1,$2,$3,$4,'CASH_EXPENSE',-$5::numeric,$6::numeric,$6::numeric-$5::numeric,
              $7::bigint+1,$8,now(),$9)
      RETURNING id,balance_after,sequence
    )
    UPDATE more_price.financial_states s
    SET balance=m.balance_after,version=m.sequence,last_movement_id=m.id
    FROM movement m WHERE s.event_id=$2 AND s.account_id=$3
    RETURNING s.account_id`, [operationId, event, accountId, actor, total, cash.balance, cash.version,
      cash.last_movement_id, reason]);
  if (updated.rows.length !== 1) throw new SaleError(409, 'No se pudo registrar el egreso de caja');
}

async function confirmPurchase(pool: DatabasePool, event: string, actor: string, key: string, body: Record<string, unknown>) {
  const { supplierId, payment, accountId, items, total } = purchaseData(body);
  const fingerprint = createHash('sha256').update(JSON.stringify([
    'purchase-v1', event, actor, supplierId, payment, accountId, items,
  ])).digest();
  const trial = process.env.VERCEL_ENV === 'preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT === event;
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const {rows: [permission]} = await db.query(`
      SELECT e.status FROM more_price.event_users eu
      JOIN more_price.users u ON u.id=eu.user_id JOIN more_price.events e ON e.id=eu.event_id
      WHERE eu.event_id=$1 AND eu.user_id=$2 AND e.code='TUKI-BEBIDAS-V1' AND u.status='ACTIVE'
        AND (eu.role='ADMIN' OR ($3::boolean AND eu.role='OPERATOR'))
      FOR SHARE OF eu,u,e`, [event, actor, trial]);
    if (!permission) throw new SaleError(403, 'No tenés permiso para registrar compras en este evento');

    const {rows: [supplier]} = await db.query(`
      SELECT name FROM more_price.suppliers
      WHERE id=$1 AND notes=$2 AND status='ACTIVE' AND email LIKE '%@proveedores.example.invalid'
      FOR SHARE`, [supplierId, 'Tuki bebidas ' + event]);
    const supplierName = supplier?.name;
    const reason = 'Compra a ' + supplierName + (payment === 'CASH' ? ' en efectivo' : ' por transferencia');
    const notes = JSON.stringify({supplierId, supplierName, payment, total, items});
    const operation = supplier && (await db.query(`
      INSERT INTO more_price.operations
        (event_id,user_id,type,status,idempotency_key,request_fingerprint,reason,notes)
      VALUES ($1,$2,'PURCHASE','CONFIRMED',$3,$4,$5,$6)
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`,
      [event, actor, key, fingerprint, reason, notes])).rows[0];
    if (!operation) {
      // Una respuesta perdida se recupera incluso si luego se desactivó el proveedor.
      const {rows: [prior]} = await db.query(`
        SELECT id AS "operationId",notes::jsonb->>'total' AS total,notes::jsonb->>'payment' AS payment,
               notes::jsonb->>'supplierName' AS "supplierName"
        FROM more_price.operations WHERE event_id=$1 AND user_id=$2 AND idempotency_key=$3
          AND request_fingerprint=$4 AND type='PURCHASE' AND status='CONFIRMED'`,
        [event, actor, key, fingerprint]);
      if (!prior) throw new SaleError(409, supplier
        ? 'La clave ya está asociada a otra operación' : 'El proveedor no está activo en este evento');
      await db.query('COMMIT');
      return prior;
    }
    if (permission.status !== 'ACTIVE') throw new SaleError(409, 'El evento no está activo para registrar compras');
    const operationId = String(operation.id);
    await receiveInventory(db, event, actor, operationId, items, 'PURCHASE', reason);
    if (accountId) await payCash(db, event, actor, operationId, accountId, total, reason);
    const metadata = JSON.stringify({supplierId, payment, total, currency: 'UYU', accountId, lines: items.length});
    await db.query(`
      INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata)
      VALUES ($1,$2,'PURCHASE_CONFIRMED','OPERATION',$3,$4::jsonb)`, [event, actor, operationId, metadata]);
    await db.query('COMMIT');
    return {operationId, total, payment, supplierName};
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la compra'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createPurchaseHandler(options: {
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
      const body = await readBody(request, 64 * 1024);
      reply(response, 200, await confirmPurchase(options.pool, event, uuid(actor), keys[0], body));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, {error: error.message});
      } else {
        reply(response, 500, {error: 'No se pudo registrar la compra'});
        options.onError?.(error);
      }
    }
  };
}
