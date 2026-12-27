import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, uuid, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

function details(body: Record<string, unknown>) {
  function field(key: string, max: number) {
    const raw = body[key] ?? '';
    if (typeof raw !== 'string' || /[\x00-\x1f\p{Cs}]/u.test(raw)) {
      throw new SaleError(400, 'Revisá los datos del proveedor');
    }
    const value = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if ([...value].length > max) throw new SaleError(400, 'Uno de los campos es demasiado largo');
    return value || null;
  }
  const name = field('name', 200), email = field('email', 255);
  if (!name) throw new SaleError(400, 'Ingresá el nombre del proveedor');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new SaleError(400, 'Revisá el correo');
  return {name, email, contact: field('contact', 150), phone: field('phone', 50), city: field('city', 300)};
}

async function createSupplier(pool: DatabasePool, actor: string, event: string, key: string, data: ReturnType<typeof details>) {
  const scope = 'Tuki bebidas ' + event;
  const fingerprint = createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const permission = await db.query(
      "SELECT 1 FROM more_price.event_users eu JOIN more_price.users u ON u.id=eu.user_id " +
      "JOIN more_price.events e ON e.id=eu.event_id WHERE e.id=$1 AND eu.user_id=$2 AND eu.role='ADMIN' " +
      "AND e.code='TUKI-BEBIDAS-V1' AND u.status='ACTIVE' AND e.status='ACTIVE' FOR SHARE OF eu,u,e", [event, actor]);
    if (!permission.rows.length) throw new SaleError(403, 'Se requiere administración del evento');
    // Serializar altas en este evento, incluso dos intentos con claves distintas y el mismo nombre.
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['supplier:' + event]);
    const {rows:[prior]} = await db.query(
      "SELECT entity_id, metadata->>'fingerprint' AS fingerprint FROM more_price.audit_log " +
      "WHERE event_id=$1 AND actor_user_id=$2 AND action='EVENT_SUPPLIER_CREATED' AND metadata->>'idempotencyKey'=$3",
      [event, actor, key]);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new SaleError(409, 'La clave ya se utilizó para otra alta');
      await db.query('COMMIT');
      return {supplierId: prior.entity_id, name: data.name};
    }
    const duplicate = await db.query(
      "SELECT 1 FROM more_price.suppliers WHERE notes=$1 AND status='ACTIVE' AND lower(name)=lower($2)",
      [scope, data.name]);
    if (duplicate.rows.length) throw new SaleError(409, 'Ya existe un proveedor con ese nombre');
    const {rows:[row]} = await db.query(
      'INSERT INTO more_price.suppliers(name,contact_name,email,phone,address,notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [data.name, data.contact, data.email, data.phone, data.city, scope]);
    await db.query(
      "INSERT INTO more_price.audit_log(event_id,actor_user_id,action,entity_type,entity_id,metadata) " +
      "VALUES ($1,$2,'EVENT_SUPPLIER_CREATED','SUPPLIER',$3,$4::jsonb)",
      [event, actor, row.id, JSON.stringify({idempotencyKey:key, fingerprint})]);
    await db.query('COMMIT');
    return {supplierId:row.id, name:data.name};
  } catch (error) {
    try { await db.query('ROLLBACK'); } catch { releaseError = new Error('No se pudo revertir el alta'); }
    throw error;
  } finally { db.release(releaseError); }
}

export function createLiveSupplierHandler(options: {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
}) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method !== 'POST') {
        response.setHeader('Allow','POST');
        throw new SaleError(405, 'Método no permitido');
      }
      const actor = await options.authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const event = uuid((request.url ?? '').split('/')[2]);
      if (process.env.VERCEL_ENV !== 'production' || event !== process.env.TUKI_SHIFT_EVENT) {
        throw new SaleError(403, 'Alta de proveedores no disponible');
      }
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || keys[0].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const data = details(await readBody(request, 8192));
      reply(response, 200, await createSupplier(options.pool, uuid(actor), event, keys[0], data));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection','close');
        reply(response, error.status, {error:error.message});
      } else {
        reply(response, 500, {error:'No se pudo guardar el proveedor'});
        options.onError?.(error);
      }
    }
  };
}
