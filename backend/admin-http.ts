import { readBody, reply } from './http-json.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, type DatabaseClient, type DatabasePool } from './cash-sale.ts';

type PasswordHasher = (password: string) => Promise<{ salt: Buffer; hash: Buffer }>;
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const membershipPath = new RegExp('^/admin/events/(' + uuid + ')/users/(' + uuid + ')$', 'i');
const accessPath = new RegExp('^/admin/events/(' + uuid + ')/access$', 'i');
const roles = new Set(['ADMIN', 'OPERATOR', 'VIEWER']);

async function administrator(db: DatabaseClient, actor: string, lock = false) {
  const { rows } = await db.query(`
    SELECT 1 FROM more_price.platform_admins a
    JOIN more_price.users u ON u.id=a.user_id
    WHERE a.user_id=$1 AND u.status='ACTIVE'${lock ? ' FOR SHARE OF a, u' : ''}`, [actor]);
  if (!rows.length) throw new SaleError(403, 'Se requiere el rol de administrador de plataforma');
}

async function transaction<T>(pool: DatabasePool, actor: string, work: (db: DatabaseClient) => Promise<T>) {
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN');
    await administrator(db, actor, true);
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la operación administrativa'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createAdminHandler({ pool, authenticate, hashPassword, onError }: {
  pool: DatabasePool;
  authenticate(request: IncomingMessage): Promise<string | null>;
  hashPassword: PasswordHasher;
  onError?(error: unknown): void;
}) {
  let activeHashes = 0;
  return async (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url?.split('?', 1)[0] ?? '';
    const membership = membershipPath.exec(path);
    const access = accessPath.exec(path);
    const createUser = path === '/admin/users';
    if (!createUser && !membership && !access) {
      reply(response, 404, { error: 'Ruta administrativa inexistente' });
      return;
    }
    const method = createUser ? 'POST' : 'PUT';
    if (request.method !== method) {
      response.setHeader('Allow', method);
      reply(response, 405, { error: 'Método no permitido' });
      return;
    }

    try {
      const actor = await authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const body = await readBody(request);
      if (createUser) {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const name = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        const password = body.password;
        if (!/^[^\s@]+@[^\s@]+$/.test(email) || [...email].length > 255 || !name ||
            [...name].length > 150 || email.includes('\0') || name.includes('\0') ||
            typeof password !== 'string' || [...password].length < 15 || Buffer.byteLength(password) > 512) {
          throw new SaleError(400, 'Correo, nombre o contraseña inválidos');
        }
        const db = await pool.connect();
        try { await administrator(db, actor); }
        finally { db.release(); }
        if (activeHashes >= 2) throw new SaleError(429, 'Demasiadas altas simultáneas');
        activeHashes++;
        const { salt, hash } = await hashPassword(password).finally(() => { activeHashes--; });
        const user = await transaction(pool, actor, async db => {
          const { rows: [row] } = await db.query(`
            INSERT INTO more_price.users (email,display_name) VALUES ($1,$2)
            ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, [email, name]);
          if (!row) throw new SaleError(409, 'El correo ya pertenece a un usuario');
          await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)',
            [row.id, salt, hash]);
          await db.query(`
            INSERT INTO more_price.audit_log (actor_user_id,action,entity_type,entity_id)
            VALUES ($1,'CREATE_USER','USER',$2)`, [actor, row.id]);
          return { userId: row.id, email, displayName: name };
        });
        reply(response, 201, user);
        return;
      }

      const eventId = (membership ?? access)![1];
      const role = body.role;
      if (typeof role !== 'string' || !roles.has(role)) throw new SaleError(400, 'Rol de evento inválido');
      const result = await transaction(pool, actor, async db => {
        const event = await db.query(`SELECT e.id FROM more_price.events e JOIN more_price.event_users eu
          ON eu.event_id=e.id WHERE e.id=$1 AND eu.user_id=$2 AND eu.role='ADMIN' FOR SHARE OF e,eu`, [eventId,actor]);
        if (!event.rows.length) throw new SaleError(403, 'Se requiere administración de este evento');
        let userId = membership?.[2];
        if (!userId) {
          if (typeof body.email !== 'string') throw new SaleError(400, 'Ingresá el correo del usuario');
          const user = await db.query('SELECT id FROM more_price.users WHERE lower(email)=$1 AND status=\'ACTIVE\'', [body.email.trim().toLowerCase()]);
          if (!user.rows.length) throw new SaleError(404, 'Primero creá el usuario con ese correo');
          userId = String(user.rows[0].id);
        }
        if (userId === actor && role !== 'ADMIN') throw new SaleError(409, 'No podés quitarte tu propio acceso administrativo');
        const membershipLock = eventId.toLowerCase() + ':' + userId.toLowerCase();
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [membershipLock]);
        const user = await db.query('SELECT id FROM more_price.users WHERE id=$1 FOR KEY SHARE', [userId]);
        if (!event.rows.length || !user.rows.length) throw new SaleError(404, 'Evento o usuario inexistente');
        const { rows: [previous] } = await db.query(`
          SELECT role FROM more_price.event_users WHERE event_id=$1 AND user_id=$2 FOR UPDATE`, [eventId, userId]);
        if (previous?.role !== role) {
          await db.query(`
            INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,$3)
            ON CONFLICT (event_id,user_id) DO UPDATE SET role=EXCLUDED.role`, [eventId, userId, role]);
          await db.query(`
            INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata)
            VALUES ($1,$2,'SET_EVENT_USER_ROLE','USER',$3,jsonb_build_object('before',$4::text,'after',$5::text))`,
            [eventId, actor, userId, previous?.role ?? null, role]);
        }
        return { eventId: eventId.toLowerCase(), userId: userId.toLowerCase(), role };
      });
      reply(response, 200, result);
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, { error: error.message });
      } else {
        reply(response, 500, { error: 'No se pudo completar la operación administrativa' });
        onError?.(error);
      }
    }
  };
}
