import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

const teamPath = /^\/admin\/events\/([^/]+)\/team$/;
const roles = new Set(['ADMIN', 'OPERATOR', 'VIEWER']);
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
const invalidLink = () => new SaleError(400, 'El enlace de invitación no es válido, venció o ya se usó.');
type PasswordHasher = (password: string) => Promise<{ salt: Buffer; hash: Buffer }>;

async function transaction<T>(pool: DatabasePool, task: (db: DatabaseClient) => Promise<T>) {
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const result = await task(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir el cambio de acceso'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

// Las escrituras de un integrante se serializan con su fila. La marca se toma
// después del bloqueo, incluso si una transacción más antigua esperó su turno.
async function audit(
  db: DatabaseClient, event: string, actor: string, user: string, action: string, metadata: object,
) {
  await db.query(`
    INSERT INTO more_price.audit_log
      (event_id,actor_user_id,entity_type,entity_id,action,metadata,occurred_at)
    SELECT $1,$2,'USER',$3,$4,$5::jsonb,greatest(clock_timestamp(),max(occurred_at)+interval '1 microsecond')
    FROM more_price.audit_log
    WHERE event_id=$1 AND entity_type='USER' AND entity_id=$3 AND left(action,6)='STAFF_'`,
    [event, actor, user, action, JSON.stringify(metadata)]);
}

async function issue(
  db: DatabaseClient, event: string, actor: string, userId: string, role: string, action: 'STAFF_INVITED' | 'STAFF_RENEWED',
) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await audit(db, event, actor, userId, action, {role, expiresAt, tokenHash: tokenHash(token)});
  return {userId, token, expiresAt};
}

// El estado de users y sus sesiones son globales. Nunca alterar una cuenta de
// plataforma ni una cuenta compartida entre eventos desde el equipo de uno solo.
async function lockMember(db: DatabaseClient, event: string, user: string) {
  const {rows: [member]} = await db.query(`
    SELECT u.status, eu.role FROM more_price.event_users eu
    JOIN more_price.users u ON u.id=eu.user_id
    WHERE eu.event_id=$1 AND eu.user_id=$2 FOR UPDATE OF eu,u`, [event, user]);
  if (!member) return null;
  const {rows: [access]} = await db.query(`
    SELECT EXISTS(SELECT FROM more_price.platform_admins WHERE user_id=$2) AS protected,
           EXISTS(SELECT FROM more_price.event_users WHERE user_id=$2 AND event_id<>$1) AS shared,
           EXISTS(SELECT FROM more_price.user_credentials WHERE user_id=$2) AS activated`, [event, user]);
  if (access.protected || access.shared) return null;
  return {status: String(member.status), role: String(member.role), activated: !!access.activated};
}

function roleOf(value: unknown) {
  if (typeof value !== 'string' || !roles.has(value)) throw new SaleError(400, 'Rol de evento inválido');
  return value;
}

async function manage(db: DatabaseClient, event: string, actor: string, body: Record<string, unknown>) {
  const {rows: [admin]} = await db.query(`
    SELECT 1 FROM more_price.platform_admins a
    JOIN more_price.users u ON u.id=a.user_id
    JOIN more_price.event_users eu ON eu.user_id=a.user_id
    JOIN more_price.events e ON e.id=eu.event_id
    WHERE a.user_id=$2 AND eu.event_id=$1 AND eu.role='ADMIN' AND u.status='ACTIVE' AND e.status='ACTIVE'
    FOR SHARE OF a,u,eu,e`, [event, actor]);
  if (!admin || actor !== process.env.TUKI_ADMIN_ID || event !== process.env.TUKI_SHIFT_EVENT) throw new SaleError(403, 'Solo el administrador de plataforma de este evento puede gestionar el equipo');

  const action = body.action;
  if (action === 'invite') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = roleOf(body.role);
    if (!name || [...name].length > 150 || email.length > 255 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
        /[\x00-\x1f\x7f]/.test(name + email)) throw new SaleError(400, 'Nombre o correo inválidos');
    const {rows: [created]} = await db.query(`
      INSERT INTO more_price.users (display_name,email) VALUES ($1,$2)
      ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, [name, email]);
    if (!created) throw new SaleError(409, 'Ese correo ya está registrado');
    const user = String(created.id);
    await db.query('INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,$3)', [event, user, role]);
    return issue(db, event, actor, user, role, 'STAFF_INVITED');
  }

  if (action !== 'renew' && action !== 'role' && action !== 'suspend' && action !== 'restore') {
    throw new SaleError(400, 'Acción de equipo inválida');
  }
  if (typeof body.userId !== 'string') throw new SaleError(400, 'Indicá el usuario');
  const user = uuid(body.userId);
  if (user === actor.toLowerCase()) throw new SaleError(409, 'No podés modificar tu propia cuenta');
  const member = await lockMember(db, event, user);
  if (!member) throw new SaleError(403, 'Esta cuenta no se puede gestionar en este evento');
  if (member.status !== (action === 'restore' ? 'DISABLED' : 'ACTIVE')) {
    throw new SaleError(409, 'El estado de la cuenta no permite esta acción');
  }
  if (action === 'renew') {
    if (member.activated) throw new SaleError(409, 'La cuenta ya está activada');
    return issue(db, event, actor, user, member.role, 'STAFF_RENEWED');
  }

  // El alta de turno toma FOR SHARE en la misma membresía. La consulta debe
  // ejecutarse una vez obtenido el bloqueo para ver aperturas concurrentes.
  const {rows: [open]} = await db.query(`
    SELECT 1 FROM more_price.operations o
    WHERE o.event_id=$1 AND o.user_id=$2 AND o.type='CASH_OPEN' AND o.status='CONFIRMED'
      AND NOT EXISTS (
        SELECT FROM more_price.operations c
        WHERE c.event_id=o.event_id AND c.type='CASH_CLOSE' AND c.status='CONFIRMED'
          AND CASE WHEN c.notes IS JSON OBJECT THEN c.notes::jsonb->>'shiftId' END=o.id::text
      ) LIMIT 1`, [event, user]);
  if (open) throw new SaleError(409, 'El cajero debe cerrar su turno antes de cambiar el acceso');

  const role = action === 'role' ? roleOf(body.role) : member.role;
  const status = action === 'suspend' ? 'DISABLED' : 'ACTIVE';
  if (action === 'role') {
    if (role === member.role) return {userId: user, role, status};
    await db.query('UPDATE more_price.event_users SET role=$3 WHERE event_id=$1 AND user_id=$2', [event, user, role]);
  } else {
    await db.query('UPDATE more_price.users SET status=$2 WHERE id=$1', [user, status]);
  }
  await db.query('UPDATE more_price.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL', [user]);
  const change = action === 'role' ? 'STAFF_ROLE' : action === 'suspend' ? 'STAFF_SUSPENDED' : 'STAFF_RESTORED';
  await audit(db, event, actor, user, change, {role, previousRole: member.role, status, previousStatus: member.status});
  return {userId: user, role, status};
}

// Solo vale la última invitación y únicamente si ningún cambio posterior
// modificó los permisos. Suspender y restaurar no revive enlaces anteriores.
async function invitation(db: DatabaseClient, digest: string) {
  const {rows: [row]} = await db.query(`
    SELECT a.event_id, a.entity_id, u.email, eu.role
    FROM more_price.audit_log a
    JOIN more_price.users u ON u.id=a.entity_id AND u.status='ACTIVE'
    JOIN more_price.events e ON e.id=a.event_id AND e.status='ACTIVE'
    JOIN more_price.event_users eu ON eu.event_id=a.event_id AND eu.user_id=u.id
    WHERE a.entity_type='USER' AND a.action IN ('STAFF_INVITED','STAFF_RENEWED')
      AND a.metadata->>'tokenHash'=$1 AND a.metadata->>'role'=eu.role
      AND a.occurred_at > clock_timestamp()-interval '24 hours'
      AND (a.metadata->>'expiresAt')::timestamptz > clock_timestamp()
      AND NOT EXISTS (SELECT FROM more_price.user_credentials c WHERE c.user_id=u.id)
      AND NOT EXISTS (
        SELECT FROM more_price.audit_log n WHERE n.event_id=a.event_id
          AND n.entity_type='USER' AND n.entity_id=u.id AND left(n.action,6)='STAFF_'
          AND n.occurred_at>a.occurred_at
      )`, [digest]);
  if (!row) throw invalidLink();
  return {event: String(row.event_id), user: String(row.entity_id), email: String(row.email), role: String(row.role)};
}

export function createTeamHandler({pool, authenticate, hashPassword, onError}: {
  pool: DatabasePool;
  authenticate(request: IncomingMessage): Promise<string | null>;
  hashPassword: PasswordHasher;
  onError?(error: unknown): void;
}) {
  let activeHashes = 0;

  async function activate(body: Record<string, unknown>) {
    const {token, password} = body;
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) throw invalidLink();
    if (typeof password !== 'string' || [...password].length < 15 || Buffer.byteLength(password) > 512) {
      throw new SaleError(400, 'La contraseña requiere al menos 15 caracteres y un máximo de 512 bytes');
    }
    const digest = tokenHash(token);
    const db = await pool.connect();
    let target;
    try { target = await invitation(db, digest); }
    finally { db.release(); }
    if (target.event !== process.env.TUKI_SHIFT_EVENT) throw invalidLink();
    if (activeHashes >= 2) throw new SaleError(429, 'Demasiadas activaciones simultáneas');
    activeHashes++;
    const {salt, hash} = await hashPassword(password).finally(() => { activeHashes--; });
    const {event, user} = target;
    return transaction(pool, async client => {
      const member = await lockMember(client, event, user);
      if (!member || member.activated || member.status !== 'ACTIVE') throw invalidLink();
      const current = await invitation(client, digest);
      if (current.event !== event || current.user !== user) throw invalidLink();
      const {rows} = await client.query(`
        INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash)
        VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING RETURNING user_id`, [user, salt, hash]);
      if (!rows.length) throw invalidLink();
      await audit(client, event, user, user, 'STAFF_ACTIVATED', {role: current.role});
      return {email: current.email};
    });
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url?.split('?', 1)[0] ?? '';
    const team = teamPath.exec(path);
    if (!team && path !== '/auth/team-activate') return reply(response, 404, {error: 'Ruta inexistente'});
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return reply(response, 405, {error: 'Método no permitido'});
    }
    try {
      if (!team) {
        reply(response, 200, await activate(await readBody(request)));
        return;
      }
      const actor = await authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const event = uuid(team[1]);
      const body = await readBody(request);
      const result = await transaction(pool, db => manage(db, event, actor, body));
      reply(response, body.action === 'invite' ? 201 : 200, result);
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, {error: error.message});
      } else {
        reply(response, 500, {error: 'No se pudo completar el cambio de acceso'});
        onError?.(error);
      }
    }
  };
}
