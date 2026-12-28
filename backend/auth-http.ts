import { createImportHandler } from './import-http.ts';
import { createBatchImportHandler } from './purchases-import.ts';
import { createPurchaseHandler } from './purchases.ts';
import { createSupplierPaymentHandler } from './supplier-payments.ts';
import { createCashShiftHandler } from './cash-shifts.ts';
import { createRefundHandler } from './refunds.ts';
import { createLiveSupplierHandler } from './live-suppliers.ts';
import { argon2, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { DatabasePool } from './cash-sale.ts';
import { createSalesHandler } from './sales-http.ts';
import { createAdminHandler } from './admin-http.ts';
import { createTeamHandler } from './team-http.ts';
import { createCatalogHandler } from './catalog-http.ts';
import { createRestockHandler } from './restock-http.ts';
import { createStockAdjustmentHandler } from './stock-adjustment-http.ts';
import { createCatalogWriteHandler } from './catalog-write-http.ts';

const cookieName = '__Host-more_price_session';
const sessionHours = 8;
const windowMs = 15 * 60 * 1000;
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(32);

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => argon2('argon2id', {
    message: Buffer.from(password, 'utf8'), nonce: salt, parallelism: 1,
    memory: 19456, passes: 2, tagLength: 32,
  }, (error, result) => error ? reject(error) : resolve(result)));
}

const digest = (token: string) => createHash('sha256').update(token).digest();

export function tokenFrom(request: IncomingMessage) {
  const values = (request.headers.cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith(cookieName + '='));
  const token = values.length === 1 ? values[0].slice(cookieName.length + 1) : '';
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function cookie(token: string, age: number) {
  return cookieName + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + age;
}

function connection(pool: DatabasePool) {
  return async (sql: string, parameters?: unknown[]) => {
    const client = await pool.connect();
    try {
      return await client.query(sql, parameters);
    } finally {
      client.release();
    }
  };
}

// Intended for a trusted provisioning process, outside the public HTTP API.
export async function hashUserPassword(password: string) {
  if (typeof password !== 'string' || [...password].length < 15 || Buffer.byteLength(password) > 512) {
    throw new Error('La contraseña requiere al menos 15 caracteres y un máximo de 512 bytes');
  }
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return { salt, hash };
}

export async function setUserPassword(pool: DatabasePool, userId: string, password: string) {
  const { salt, hash } = await hashUserPassword(password);
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    const user = await client.query('SELECT id FROM more_price.users WHERE id = $1 FOR UPDATE', [userId]);
    if (!user.rows.length) throw new Error('Usuario inexistente');
    await client.query(`
      INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)
      ON CONFLICT (user_id) DO UPDATE SET password_salt=EXCLUDED.password_salt, password_hash=EXCLUDED.password_hash`,
      [userId, salt, hash]);
    await client.query('UPDATE more_price.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
    await client.query('COMMIT');
  } catch (error) {
    try { await client.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la actualización de credenciales'); }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export function createApplicationHandler({ pool, origin, onError, allowLoopbackHttp = false }: {
  pool: DatabasePool; origin: string; allowLoopbackHttp?: boolean; onError?(error: unknown): void;
}) {
  const publicUrl = new URL(origin);
  const loopback = allowLoopbackHttp && publicUrl.protocol === 'http:' && publicUrl.hostname === '127.0.0.1';
  if (publicUrl.origin !== origin || (publicUrl.protocol !== 'https:' && !loopback)) {
    throw new Error('El origen público debe ser un origen HTTPS exacto');
  }

  const query = connection(pool);
  const limits = new Map<string, { hits: number; ends: number }>();
  let nextSweep = 0;
  let activeVerifications = 0;
  function allowLogin(address: string, email: string) {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, value] of limits) if (value.ends <= now) limits.delete(key);
      nextSweep = now + 60_000;
    }
    const keys = ['address:' + address, 'email:' + email];
    const entries = keys.map(key => {
      const count = limits.get(key);
      return count && count.ends > now ? count : { hits: 0, ends: now + windowMs };
    });
    if (entries[0].hits >= 30 || entries[1].hits >= 5 || activeVerifications >= 2) return false;
    if (limits.size + keys.filter(key => !limits.has(key)).length > 10_000) return false;
    keys.forEach((key, index) => {
      entries[index].hits++;
      limits.set(key, entries[index]);
    });
    return true;
  }

  const authenticateSession = async (request: IncomingMessage) => {
      const token = tokenFrom(request);
      if (!token) return null;
      const { rows } = await query(`
        UPDATE more_price.sessions s SET last_seen_at=clock_timestamp()
        FROM more_price.users u
        WHERE s.token_hash=$1 AND s.user_id=u.id AND u.status='ACTIVE'
          AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
          AND s.last_seen_at > clock_timestamp() - interval '30 minutes'
        RETURNING s.user_id`, [digest(token)]);
      // Un cambio de cuenta en otra pestaña nunca puede reasignar un pedido abierto.
      const expected = request.headers['x-tuki-user'];
      if (expected !== undefined && expected !== rows[0]?.user_id) return null;
      return rows[0] ? String(rows[0].user_id) : null;
  };
  const sales = createSalesHandler({ pool, authenticate: async () => null, authenticateRequest: authenticateSession, onError });
  const catalog = createCatalogHandler({ pool, authenticate: authenticateSession, onError });
  const restock = createRestockHandler({ pool, authenticate: authenticateSession, onError });
  const adjustment = createStockAdjustmentHandler({ pool, authenticate: authenticateSession, onError });
  const catalogWrite = createCatalogWriteHandler({ pool, authenticate: authenticateSession, onError });
  const imports = createImportHandler({ pool, authenticate: authenticateSession, onError });
  const purchases = createPurchaseHandler({ pool, authenticate: authenticateSession, onError });
  const paySupplier = createSupplierPaymentHandler({ pool, authenticate: authenticateSession, onError });
  const shifts = createCashShiftHandler({ pool, authenticate: authenticateSession, onError });
  const refunds = createRefundHandler({ pool, authenticate: authenticateSession, onError });
  const suppliers = createLiveSupplierHandler({ pool, authenticate: authenticateSession, onError });
  const confirmImport = createBatchImportHandler({ pool, authenticate: authenticateSession, onError });
  const admin = createAdminHandler({ pool, authenticate: authenticateSession, hashPassword: hashUserPassword, onError });
  const team = createTeamHandler({ pool, authenticate: authenticateSession, hashPassword: hashUserPassword, onError });

  return async (request: IncomingMessage, response: ServerResponse) => {
    const reply = (status: number, body: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    };

    try {
      const path = request.url?.split('?', 1)[0];
      if ((request.method === 'POST' || request.method === 'PUT') && request.headers.origin !== origin) {
        reply(403, { error: 'Origen no permitido' });
        return;
      }
      if (path === '/auth/preview-trial') {
        const eventId = process.env.TUKI_PREVIEW_TRIAL_EVENT;
        if (process.env.VERCEL_ENV !== 'preview' || !eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
          reply(404, {error:'Prueba no habilitada'}); return;
        }
        if (request.method !== 'POST') { reply(405, {error:'Método no permitido'}); return; }
        const token = randomBytes(32).toString('base64url');
        const result = await query(`
          INSERT INTO more_price.sessions(user_id,token_hash,expires_at)
          SELECT u.id,$2,now()+interval '8 hours'
          FROM more_price.users u
          JOIN more_price.event_users eu ON eu.user_id=u.id
          JOIN more_price.events e ON e.id=eu.event_id
          WHERE u.email=$3 AND u.status='ACTIVE' AND eu.event_id=$1 AND eu.role='OPERATOR'
            AND e.status='ACTIVE' AND NOT EXISTS (SELECT FROM more_price.platform_admins a WHERE a.user_id=u.id)
            AND NOT EXISTS (SELECT FROM more_price.event_users other WHERE other.user_id=u.id AND other.event_id<>eu.event_id)
          RETURNING user_id`, [eventId,digest(token),'tuki-preview-'+eventId+'@example.invalid']);
        if (!result.rows.length) { reply(403, {error:'Prueba no disponible'}); return; }
        response.setHeader('Set-Cookie', cookie(token, sessionHours * 3600));
        reply(200, {eventId}); return;
      }
      if (path === '/auth/appearance' || path === '/auth/appearance/light' || path === '/auth/appearance/dark') {
        const user = await authenticateSession(request);
        if (!user) { reply(401, {error:'Autenticación requerida'}); return; }
        if (request.method === 'GET' && path === '/auth/appearance') {
          const result = await query('SELECT appearance FROM more_price.users WHERE id=$1', [user]);
          reply(200, {theme:result.rows[0].appearance});
        } else if (request.method === 'PUT' && path !== '/auth/appearance') {
          const theme = path.endsWith('/dark') ? 'dark' : 'light';
          await query('UPDATE more_price.users SET appearance=$1 WHERE id=$2', [theme,user]);
          reply(200, {theme});
        } else reply(405, {error:'Método no permitido'});
        return;
      }
      if (path === '/events' || (path && /^\/events\/[^/]+\/(catalog|ledger|workspace)$/.test(path))) {
        await catalog(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/inventory\/receipts$/.test(path)) {
        await restock(request, response);
        return;
      }
      if (path && (/^\/catalog\/(customers|suppliers|products)(\/[^/]+)?$/.test(path) || /^\/events\/[^/]+\/prices\/[^/]+$/.test(path))) {
        await catalogWrite(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/inventory\/adjustments$/.test(path)) {
        await adjustment(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/sales\/[^/]+\/refunds$/.test(path)) {
        await refunds(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/suppliers$/.test(path)) {
        await suppliers(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/cash-shifts$/.test(path)) {
        await shifts(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/supplier-payments$/.test(path)) {
        await paySupplier(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/purchases$/.test(path)) {
        await purchases(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/inventory\/imports\/confirm$/.test(path)) {
        await confirmImport(request, response);
        return;
      }
      if (path && /^\/events\/[^/]+\/inventory\/imports\/(extract|preview)$/.test(path)) {
        await imports(request, response);
        return;
      }
      if (path === '/auth/team-activate' || (path && /^\/admin\/events\/[^/]+\/team$/.test(path))) {
        if (process.env.VERCEL_ENV !== 'production' || !process.env.TUKI_ADMIN_ID || !process.env.TUKI_SHIFT_EVENT) {
          reply(404, {error:'Equipo no disponible'}); return;
        }
        await team(request, response);
        return;
      }
      if (path?.startsWith('/admin/')) {
        // El alta antigua permitía asignar una clave y cambiar el rol sin comprobar turnos.
        if (process.env.VERCEL_ENV === 'production' && process.env.TUKI_ADMIN_ID) {
          reply(403, {error:'Administrá los accesos desde Usuarios.'}); return;
        }
        await admin(request, response);
        return;
      }
      if (path !== '/auth/login' && path !== '/auth/logout' && path !== '/auth/activate') {
        await sales(request, response);
        return;
      }
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        reply(405, { error: 'Método no permitido' });
        return;
      }
      if (path === '/auth/logout') {
        const token = tokenFrom(request);
        if (request.headers['x-tuki-user'] !== undefined && !await authenticateSession(request)) {
          reply(401, { error: 'La sesión cambió. Volvé a ingresar.' }); return;
        }
        if (token) await query('UPDATE more_price.sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [digest(token)]);
        response.setHeader('Set-Cookie', cookie('', 0));
        response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
        return;
      }

      if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
        reply(415, { error: 'Se requiere application/json' });
        return;
      }
      const parts: Buffer[] = [];
      let size = 0;
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > 4096) {
          response.setHeader('Connection', 'close');
          reply(413, { error: 'Solicitud demasiado grande' });
          return;
        }
        parts.push(bytes);
      }

      let body;
      try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts))); }
      catch { reply(400, { error: 'JSON inválido' }); return; }
      const initialAdmin = process.env.VERCEL_ENV === 'production' ? process.env.TUKI_ADMIN_ID : undefined;
      if (path === '/auth/activate') {
        // El enlace solo permite crear la primera credencial de la cuenta preasignada.
        const expected = process.env.TUKI_SETUP_DIGEST;
        const unavailable = {error:'El enlace de activación no es válido, venció o ya se usó.'};
        if (!initialAdmin || !expected || !/^[0-9a-f]{64}$/.test(expected) ||
            typeof body?.token !== 'string' || !/^[\w-]{43}$/.test(body.token) ||
            !timingSafeEqual(digest(body.token),Buffer.from(expected,'hex'))) {
          reply(403, unavailable);
          return;
        }
        if (typeof body.password !== 'string' || [...body.password].length < 15 || Buffer.byteLength(body.password) > 512) {
          reply(400, {error:'Elegí una contraseña de al menos 15 caracteres y hasta 512 bytes.'});
          return;
        }
        if (!allowLogin(request.socket.remoteAddress ?? '', 'activation')) {
          reply(429, {error:'Demasiados intentos. Intentá más tarde.'});
          return;
        }
        activeVerifications++;
        try {
          const {salt,hash} = await hashUserPassword(body.password);
          const result = await query(
            "WITH credential AS (" +
            " INSERT INTO more_price.user_credentials(user_id,password_salt,password_hash)" +
            " SELECT u.id,$2,$3 FROM more_price.users u JOIN more_price.platform_admins a ON a.user_id=u.id" +
            " WHERE u.id=$1 AND u.status='ACTIVE' AND u.created_at > now()-interval '7 days'" +
            " ON CONFLICT(user_id) DO NOTHING RETURNING user_id" +
            ") INSERT INTO more_price.audit_log(actor_user_id,action,entity_type,entity_id)" +
            " SELECT user_id,'ADMIN_ACTIVATED','USER',user_id FROM credential RETURNING entity_id",
            [initialAdmin,salt,hash]);
          if (!result.rows.length) reply(409,unavailable);
          else reply(200,{activated:true});
        } finally { activeVerifications--; }
        return;
      }
      const alias = !!initialAdmin && typeof body?.email === 'string' && body.email.trim().toLowerCase()==='admin';
      if (typeof body?.email !== 'string' || typeof body?.password !== 'string' ||
          Buffer.byteLength(body.password) > 512 || body.email.length > 255 || body.email.includes('\0') ||
          (!alias && !/^[^\s@]+@[^\s@]+$/.test(body.email.trim()))) {
        reply(400, { error: 'Credenciales inválidas' });
        return;
      }
      const email = body.email.trim().toLowerCase();
      const address = request.socket.remoteAddress ?? '';
      if (!allowLogin(address, email)) {
        reply(429, { error: 'Demasiados intentos. Intentá más tarde.' });
        return;
      }

      activeVerifications++;
      try {
        const { rows: [credential] } = await query(`
          SELECT u.id, c.password_salt, c.password_hash
          FROM more_price.users u JOIN more_price.user_credentials c ON c.user_id=u.id
          WHERE ${alias?'u.id=$1::uuid':'lower(u.email)=$1'} AND u.status='ACTIVE'`, [alias?initialAdmin:email]);
        const salt = credential?.password_salt;
        const hash = credential?.password_hash;
        const validFormat = Buffer.isBuffer(salt) && salt.length === 16 && Buffer.isBuffer(hash) && hash.length === 32;
        const candidate = await derive(body.password, validFormat ? salt : dummySalt);
        if (!timingSafeEqual(candidate, validFormat ? hash : dummyHash) || !validFormat) {
          reply(401, { error: 'Credenciales inválidas' });
          return;
        }

        const token = randomBytes(32).toString('base64url');
        // Lock the user before checking the credential again so a concurrent
        // password change either invalidates this session or prevents creation.
        const session = await query(`
          WITH locked_user AS MATERIALIZED (
            SELECT id FROM more_price.users WHERE id=$1 AND status='ACTIVE' FOR SHARE
          )
          INSERT INTO more_price.sessions (user_id,token_hash,expires_at)
          SELECT u.id,$2,now() + interval '8 hours'
          FROM locked_user u JOIN more_price.user_credentials c ON c.user_id=u.id
          WHERE c.password_hash=$3 AND c.password_salt=$4
          FOR SHARE OF c
          RETURNING user_id`, [credential.id, digest(token), hash, salt]);
        if (!session.rows.length) {
          reply(401, { error: 'Credenciales inválidas' });
          return;
        }
        response.setHeader('Set-Cookie', cookie(token, sessionHours * 3600));
        limits.delete('email:' + email);
        const addressLimit = limits.get('address:' + address);
        if (addressLimit) addressLimit.hits = Math.max(0, addressLimit.hits - 1);
        reply(200, { userId: credential.id });
      } finally {
        activeVerifications--;
      }
    } catch (error) {
      if (!response.headersSent) reply(500, { error: 'No se pudo procesar la solicitud' });
      onError?.(error);
    }
  };
}

export function createApplicationServer(options: Parameters<typeof createApplicationHandler>[0]) {
  return createServer(createApplicationHandler(options));
}
