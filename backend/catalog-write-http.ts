import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, units, uuid, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

// Escritura de catálogos globales (clientes, proveedores, productos) y de precios por evento.
// Catálogos: solo administradores de plataforma. Precios: solo administradores del evento.
// Cada escritura:
//  - es idempotente por clave (misma clave y mismo contenido = mismo resultado; otro contenido = 409),
//  - queda en audit_log con el estado anterior y el posterior,
//  - no borra: "dar de baja" es cambiar el estado a INACTIVE.
// Un cambio de precio afecta solo a las ventas futuras: cada venta conserva el precio con el que se cobró.

type Db = { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }> };

const DOCUMENT_TYPES = ['RUT', 'CI', 'DNI', 'OTRO'];
const TAX_RATES = [0, 10, 22];
const CURRENCIES = ['UYU', 'USD'];
const STATUS: Record<string, string> = { ACTIVO: 'ACTIVE', INACTIVO: 'INACTIVE', ACTIVE: 'ACTIVE', INACTIVE: 'INACTIVE' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown, field: string, max: number, required: boolean): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new SaleError(400, `Falta ${field}`);
    return null;
  }
  if (typeof value !== 'string') throw new SaleError(400, `${field} debe ser texto`);
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) throw new SaleError(400, `Falta ${field}`);
    return null;
  }
  if (trimmed.includes('\0')) throw new SaleError(400, `${field} contiene caracteres no permitidos`);
  if ([...trimmed].length > max) throw new SaleError(400, `${field} supera ${max} caracteres`);
  return trimmed;
}

function email(value: unknown, required: boolean): string | null {
  const v = text(value, 'El email', 255, required);
  if (v && !EMAIL.test(v)) throw new SaleError(400, 'El email no tiene un formato válido');
  return v;
}

function status(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'ACTIVE';
  const mapped = typeof value === 'string' ? STATUS[value.trim().toUpperCase()] : undefined;
  if (!mapped) throw new SaleError(400, 'El estado debe ser ACTIVO o INACTIVO');
  return mapped;
}

function validateCustomer(body: Record<string, unknown>) {
  const documentType = body.documentType === undefined || body.documentType === '' ? 'OTRO' : String(body.documentType).trim().toUpperCase();
  if (!DOCUMENT_TYPES.includes(documentType)) throw new SaleError(400, 'El tipo de documento debe ser RUT, CI, DNI u OTRO');
  return {
    document_type: documentType,
    document: text(body.document, 'El documento', 50, false),
    name: text(body.name, 'El nombre', 200, true),
    email: email(body.email, false),
    phone: text(body.phone, 'El teléfono', 50, false),
    address: text(body.address, 'La dirección', 300, false),
    notes: text(body.notes, 'Las notas', 1000, false),
    status: status(body.status),
  };
}

function validateSupplier(body: Record<string, unknown>) {
  return {
    name: text(body.name, 'El nombre', 200, true),
    legal_name: text(body.legalName, 'La razón social', 200, true),
    tax_id: text(body.document, 'El RUT', 50, true),
    address: text(body.address, 'La dirección', 300, true),
    email: email(body.email, true),
    contact_name: text(body.contact, 'El contacto', 150, true),
    phone: text(body.phone, 'El teléfono', 50, false),
    notes: text(body.notes, 'Las notas', 1000, false),
    status: status(body.status),
  };
}

function validateProduct(body: Record<string, unknown>) {
  const sku = text(body.sku, 'El código', 100, true)!.toUpperCase();
  if (/^~[0-9A-F-]{36}:/.test(sku)) throw new SaleError(400, 'Prefijo reservado para productos del evento');
  const raw = body.taxRate;
  const rate = raw == null || raw === '' ? 22
    : typeof raw === 'number' ? raw
    : typeof raw === 'string' && /^\d+(?:\.0+)?$/.test(raw.trim()) ? Number(raw) : NaN;
  if (!TAX_RATES.includes(rate)) throw new SaleError(400, 'La tasa de IVA debe ser 22, 10 o 0');
  return {
    sku,
    name: text(body.name, 'El nombre', 200, true),
    description: text(body.description, 'La descripción', 1000, false),
    unit: text(body.unit, 'La unidad', 30, false) ?? 'UNIT',
    tax_rate: rate,
    status: status(body.status),
  };
}

const specs = {
  customers: {
    table: 'more_price.customers', entityType: 'customer', validate: validateCustomer,
    uniqueSql: (v: Record<string, any>) => v.document === null ? null
      : { sql: 'SELECT 1 FROM more_price.customers WHERE document_type=$1 AND document=$2 AND ($3::uuid IS NULL OR id<>$3::uuid)', args: [v.document_type, v.document], message: 'Ya existe un cliente con ese documento' },
  },
  suppliers: {
    table: 'more_price.suppliers', entityType: 'supplier', validate: validateSupplier,
    uniqueSql: (v: Record<string, any>) => ({ sql: 'SELECT 1 FROM more_price.suppliers WHERE tax_id=$1 AND ($2::uuid IS NULL OR id<>$2::uuid)', args: [v.tax_id], message: 'Ya existe un proveedor con ese RUT' }),
  },
  products: {
    table: 'more_price.products', entityType: 'product', validate: validateProduct,
    uniqueSql: (v: Record<string, any>) => ({ sql: 'SELECT 1 FROM more_price.products WHERE sku=$1 AND ($2::uuid IS NULL OR id<>$2::uuid)', args: [v.sku], message: 'Ya existe un producto con ese código' }),
  },
} as const;

type Spec = (typeof specs)[keyof typeof specs];

async function platformAdmin(db: Db, actor: string) {
  const { rows } = await db.query(`
    SELECT 1 FROM more_price.platform_admins a JOIN more_price.users u ON u.id=a.user_id
    WHERE a.user_id=$1 AND u.status='ACTIVE' FOR SHARE OF a, u`, [actor]);
  if (!rows.length) throw new SaleError(403, 'Se requiere el rol de administrador de plataforma');
}

function fingerprintOf(action: string, id: string | null, values: Record<string, unknown>) {
  return createHash('sha256').update(JSON.stringify(['catalog-write-v1', action, id, values])).digest('hex');
}

async function writeCatalog(pool: DatabasePool, actor: string, spec: Spec, id: string | null, key: string, body: Record<string, unknown>) {
  const values = spec.validate(body) as Record<string, any>;
  const action = id ? `${spec.entityType.toUpperCase()}_UPDATED` : `${spec.entityType.toUpperCase()}_CREATED`;
  const fingerprint = fingerprintOf(action, id, values);
  const columns = Object.keys(values);
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await platformAdmin(db as Db, actor);
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [actor + ':' + key]);
    const replay = await db.query(`
      SELECT entity_id, metadata->>'fingerprint' AS fingerprint FROM more_price.audit_log
      WHERE actor_user_id=$1 AND action=$2 AND metadata->>'idempotencyKey'=$3 ORDER BY occurred_at DESC LIMIT 1`, [actor, action, key]);
    if (replay.rows.length) {
      if (replay.rows[0].fingerprint !== fingerprint) throw new SaleError(409, 'La clave ya se usó con otro contenido');
      await db.query('COMMIT');
      return { id: String(replay.rows[0].entity_id), replayed: true };
    }
    let before: Record<string, unknown> | null = null;
    if (id) {
      const current = await db.query(`SELECT ${columns.join(',')} FROM ${spec.table} WHERE id=$1 FOR UPDATE`, [id]);
      if (!current.rows.length) throw new SaleError(404, 'Registro no encontrado');
      before = current.rows[0];
    }
    const duplicate = spec.uniqueSql(values);
    if (duplicate) {
      const found = await db.query(duplicate.sql, [...duplicate.args, id]);
      if (found.rows.length) throw new SaleError(409, duplicate.message);
    }
    let entityId: string;
    if (id) {
      const assignments = columns.map((c, i) => `${c}=$${i + 1}`).join(', ');
      await db.query(`UPDATE ${spec.table} SET ${assignments}, updated_at=now() WHERE id=$${columns.length + 1}`,
        [...columns.map(c => values[c]), id]);
      entityId = id;
    } else {
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
      const inserted = await db.query(`INSERT INTO ${spec.table} (${columns.join(',')}) VALUES (${placeholders}) RETURNING id`,
        columns.map(c => values[c]));
      entityId = String(inserted.rows[0].id);
    }
    const after = (await db.query(`SELECT ${columns.join(',')} FROM ${spec.table} WHERE id=$1`, [entityId])).rows[0];
    await db.query(`
      INSERT INTO more_price.audit_log (actor_user_id, action, entity_type, entity_id, metadata)
      VALUES ($1,$2,$3,$4,$5::jsonb)`, [actor, action, spec.entityType, entityId,
      JSON.stringify({ idempotencyKey: key, fingerprint, before, after })]);
    await db.query('COMMIT');
    return { id: entityId, replayed: false };
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la escritura'); }
    if ((error as { code?: string })?.code === '23505') throw new SaleError(409, 'Ya existe un registro con esos datos');
    throw error;
  } finally {
    db.release(releaseError);
  }
}

// Precio y asignación de un producto a un evento. Solo administradores del evento.
async function writePrice(pool: DatabasePool, actor: string, event: string, product: string, key: string, body: Record<string, unknown>) {
  const raw = typeof body.salePrice === 'number' ? String(body.salePrice) : body.salePrice;
  if (typeof raw !== 'string') throw new SaleError(400, 'Indicá el precio de venta');
  // units() rechaza negativos, más de 4 decimales y formatos inválidos antes de tocar la base
  units(raw.trim().replace(',', '.'), 4);
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!CURRENCIES.includes(currency)) throw new SaleError(400, 'La moneda debe ser UYU o USD');
  const eventStatus = status(body.status);
  const values = { sale_price: raw.trim().replace(',', '.'), currency, status: eventStatus };
  const action = 'PRICE_SET';
  const fingerprint = fingerprintOf(action, event + ':' + product, values);
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const admin = await db.query(`
      SELECT e.status AS event_status FROM more_price.event_users eu
      JOIN more_price.users u ON u.id=eu.user_id JOIN more_price.events e ON e.id=eu.event_id
      WHERE eu.event_id=$1 AND eu.user_id=$2 AND eu.role='ADMIN' AND u.status='ACTIVE'
      FOR SHARE OF eu, u, e`, [event, actor]);
    if (!admin.rows.length) throw new SaleError(403, 'Se requiere administración del evento');
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [actor + ':' + key]);
    const replay = await db.query(`
      SELECT metadata->>'fingerprint' AS fingerprint FROM more_price.audit_log
      WHERE actor_user_id=$1 AND action=$2 AND metadata->>'idempotencyKey'=$3 ORDER BY occurred_at DESC LIMIT 1`, [actor, action, key]);
    if (replay.rows.length) {
      if (replay.rows[0].fingerprint !== fingerprint) throw new SaleError(409, 'La clave ya se usó con otro contenido');
      await db.query('COMMIT');
      return { productId: product, eventId: event, replayed: true };
    }
    if (['CLOSED', 'CANCELLED'].includes(String(admin.rows[0].event_status))) throw new SaleError(409, 'Este evento ya no admite cambios de precios');
    const catalog = await db.query(`SELECT status FROM more_price.products WHERE id=$1
      AND (sku IS NULL OR sku !~* '^~[a-f0-9-]{36}:' OR left(sku,38)='~'||$2::text||':') FOR SHARE`, [product,event]);
    if (!catalog.rows.length) throw new SaleError(404, 'Producto no encontrado');
    if (eventStatus === 'ACTIVE' && catalog.rows[0].status !== 'ACTIVE') throw new SaleError(409, 'El producto está dado de baja en el catálogo');
    await db.query(`
      INSERT INTO more_price.event_products (event_id, product_id, sale_price, currency, status)
      VALUES ($1,$2,0,$3,'INACTIVE') ON CONFLICT (event_id, product_id) DO NOTHING`, [event, product, currency]);
    const before = (await db.query(`
      SELECT sale_price::text, currency, status FROM more_price.event_products
      WHERE event_id=$1 AND product_id=$2 FOR UPDATE`, [event, product])).rows[0];
    await db.query(`
      UPDATE more_price.event_products SET sale_price=$3::numeric, currency=$4, status=$5, updated_at=now()
      WHERE event_id=$1 AND product_id=$2`, [event, product, values.sale_price, currency, eventStatus]);
    const after = (await db.query(`
      SELECT sale_price::text, currency, status FROM more_price.event_products
      WHERE event_id=$1 AND product_id=$2`, [event, product])).rows[0];
    await db.query(`
      INSERT INTO more_price.audit_log (event_id, actor_user_id, action, entity_type, entity_id, metadata)
      VALUES ($1,$2,$3,'event_product',$4,$5::jsonb)`, [event, actor, action, product,
      JSON.stringify({ idempotencyKey: key, fingerprint, before: before ?? null, after })]);
    await db.query('COMMIT');
    return { productId: product, eventId: event, replayed: false, salePrice: after.sale_price, currency: after.currency, status: after.status };
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir el cambio de precio'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createCatalogWriteHandler(options: {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
}) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const path = (request.url ?? '').split('?', 1)[0];
      const price = /^\/events\/([^/]+)\/prices\/([^/]+)$/.exec(path);
      const catalog = /^\/catalog\/(customers|suppliers|products)(?:\/([^/]+))?$/.exec(path);
      if (!price && !catalog) throw new SaleError(404, 'Ruta no encontrada');
      const expected = price ? 'PUT' : catalog![2] ? 'PUT' : 'POST';
      if (request.method !== expected) {
        response.setHeader('Allow', expected);
        throw new SaleError(405, 'Método no permitido');
      }
      const actor = await options.authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const body = await readBody(request);
      let result;
      if (price) {
        result = await writePrice(options.pool, actor, uuid(price[1]), uuid(price[2]), keys[0], body);
      } else {
        const spec = specs[catalog![1] as keyof typeof specs];
        const id = catalog![2] ? uuid(catalog![2]) : null;
        result = await writeCatalog(options.pool, actor, spec, id, keys[0], body);
      }
      reply(response, 200, result);
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, { error: error.message });
      } else {
        reply(response, 500, { error: 'No se pudo guardar el registro' });
        options.onError?.(error);
      }
    }
  };
}
