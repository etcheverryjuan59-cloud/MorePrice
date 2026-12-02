import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, uuid, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

// Escritura de catálogos globales: clientes y proveedores.
// Solo administradores de plataforma. Cada alta o cambio:
//  - es idempotente por clave (misma clave y mismo contenido = mismo resultado; otro contenido = 409),
//  - queda en audit_log con el estado anterior y el posterior,
//  - no borra: "dar de baja" es cambiar el estado a INACTIVE.

type Db = { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }> };

const DOCUMENT_TYPES = ['RUT', 'CI', 'DNI', 'OTRO'];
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
} as const;

type Spec = (typeof specs)[keyof typeof specs];

async function administrator(db: Db, actor: string) {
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
    await administrator(db as Db, actor);
    // Misma clave del mismo usuario: se serializan, así un reintento concurrente no duplica nada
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

export function createCatalogWriteHandler(options: {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
}) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const path = (request.url ?? '').split('?', 1)[0];
      const match = /^\/catalog\/(customers|suppliers)(?:\/([^/]+))?$/.exec(path);
      if (!match) throw new SaleError(404, 'Ruta no encontrada');
      const spec = specs[match[1] as keyof typeof specs];
      const id = match[2] ? uuid(match[2]) : null;
      const expected = id ? 'PUT' : 'POST';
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
      const result = await writeCatalog(options.pool, actor, spec, id, keys[0], await readBody(request));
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
