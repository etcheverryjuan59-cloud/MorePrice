import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

// Prueba end-to-end del ajuste de stock contra PostgreSQL real.
// Requiere una base aislada con migraciones hasta v0.5 (o v0.6) aplicadas.
const backend = process.env.MORE_PRICE_BACKEND || resolve(import.meta.dirname);
const requireBackend = createRequire(join(backend, 'package.json'));
const pg = requireBackend('pg');
const { createApplicationServer, hashUserPassword } = await import(pathToFileURL(join(backend, 'auth-http.ts')));
const port = Number(process.env.MORE_PRICE_PGPORT);
assert(port > 0 && port !== 5432, 'Usar un clúster de prueba aislado');
const pool = new pg.Pool({ host: '127.0.0.1', port, database: 'more_price_test',
  user: process.env.MORE_PRICE_PGUSER, password: process.env.MORE_PRICE_TEST_PASSWORD, connectionTimeoutMillis: 10000 });
const prefix = 'MP-ADJ-' + randomBytes(5).toString('hex');
const origin = 'https://more-price.example.invalid';
const server = createApplicationServer({ pool, origin, onError: () => {} });
const users = {};
let event, product;

async function fixture() {
  const db = await pool.connect();
  const id = async (sql, values) => (await db.query(sql, values)).rows[0].id;
  try {
    await db.query('BEGIN');
    for (const role of ['ADMIN', 'OPERATOR']) {
      const email = (prefix + '-' + role).toLowerCase() + '@example.invalid';
      const password = randomBytes(22).toString('base64url');
      const { salt, hash } = await hashUserPassword(password);
      const userId = await id('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id', [email, role]);
      await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)', [userId, salt, hash]);
      users[role] = { userId, email, password };
    }
    const admin = users.ADMIN.userId;
    await db.query('INSERT INTO more_price.platform_admins (user_id) VALUES ($1)', [admin]);
    event = await id("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [prefix, admin]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [event, admin]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'OPERATOR')", [event, users.OPERATOR.userId]);
    product = await id("INSERT INTO more_price.products (sku,name) VALUES ($1,'Bebida QA') RETURNING id", [prefix]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100)', [event, product]);
    const opening = await id("INSERT INTO more_price.operations(event_id,user_id,type,status,idempotency_key,reason) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening','Carga inicial de prueba') RETURNING id", [event, admin]);
    const movement = await id("INSERT INTO more_price.inventory_movements (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at) VALUES ($1,$2,$3,$4,'OPENING_STOCK',10,0,10,1,now()) RETURNING id", [opening, event, product, admin]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,10,1,$3)', [event, product, movement]);
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  finally { db.release(); }
}

async function stock() {
  const { rows } = await pool.query('SELECT quantity::text AS q FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2', [event, product]);
  return rows[0].q;
}
async function movementCount() {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM more_price.inventory_movements WHERE event_id=$1 AND product_id=$2 AND type='STOCK_ADJUSTMENT'", [event, product]);
  return rows[0].n;
}

try {
  await fixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method, cookie, body, key) => {
    const headers = { origin };
    if (cookie) headers.cookie = cookie;
    if (key) headers['idempotency-key'] = key;
    if (body) headers['content-type'] = 'application/json';
    return fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  };
  for (const role of ['ADMIN', 'OPERATOR']) {
    const login = await request('/auth/login', 'POST', null, { email: users[role].email, password: users[role].password });
    assert.equal(login.status, 200, `login ${role}`);
    users[role].cookie = login.headers.get('set-cookie').split(';')[0];
  }
  const adjust = (body, key, who = users.ADMIN) => request('/events/' + event + '/inventory/adjustments', 'POST', who.cookie, body, key);
  const body = (delta, reason = 'Rotura en depósito') => ({ productId: product, delta, reason });

  assert.equal(await stock(), '10.000');

  // 1) Solo administradores del evento ajustan
  assert.equal((await adjust(body('-1'), randomUUID(), users.OPERATOR)).status, 403, 'operador no ajusta');
  assert.equal(await stock(), '10.000');

  // 2) Resta con motivo: 10 - 3 = 7
  const k1 = randomUUID();
  const r1 = await adjust(body('-3'), k1);
  assert.equal(r1.status, 200);
  const a1 = await r1.json();
  assert.equal(a1.quantityBefore, '10.000');
  assert.equal(a1.quantityAfter, '7.000');
  assert.equal(a1.quantityDelta, '-3.000');
  assert.equal(await stock(), '7.000');

  // 3) Reintento con la misma clave y el mismo cuerpo: misma operación, sin movimiento nuevo
  const r1b = await adjust(body('-3'), k1);
  assert.equal(r1b.status, 200);
  assert.deepEqual(await r1b.json(), a1);
  assert.equal(await movementCount(), 1, 'el reintento no duplica el movimiento');

  // 4) Misma clave con otro contenido: rechazada
  assert.equal((await adjust(body('-2'), k1)).status, 409, 'clave reutilizada con otro cuerpo');
  assert.equal(await stock(), '7.000');

  // 5) Suma: 7 + 2 = 9
  const r2 = await adjust(body('+2', 'Conteo físico: sobrante'), randomUUID());
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).quantityAfter, '9.000');

  // 6) No puede quedar negativo: 9 - 20 rechazado y sin cambios
  assert.equal((await adjust(body('-20'), randomUUID())).status, 409, 'no se permite stock negativo');
  assert.equal(await stock(), '9.000');

  // 7) Validaciones: cero, formato, motivo vacío
  assert.equal((await adjust(body('0'), randomUUID())).status, 400, 'variación cero');
  assert.equal((await adjust(body('abc'), randomUUID())).status, 400, 'variación inválida');
  assert.equal((await adjust(body('-1', '   '), randomUUID())).status, 400, 'motivo vacío');
  assert.equal((await adjust(body('-1.2345'), randomUUID())).status, 400, 'más de 3 decimales');
  assert.equal(await stock(), '9.000');

  // 8) Carrera: dos ajustes de -5 sobre 9 => uno aplica y el otro se rechaza
  const race = await Promise.all([adjust(body('-5'), randomUUID()), adjust(body('-5'), randomUUID())]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  assert.equal(await stock(), '4.000');

  // 9) Trazabilidad: el historial reconstruye el saldo final desde la carga inicial
  const { rows: moves } = await pool.query(
    'SELECT type, quantity_delta::text AS d, quantity_before::text AS b, quantity_after::text AS a, sequence, reason FROM more_price.inventory_movements WHERE event_id=$1 AND product_id=$2 ORDER BY sequence', [event, product]);
  assert.equal(moves.length, 4, 'carga + 3 ajustes aplicados: -3, +2 y uno de los dos -5 de la carrera');
  assert.equal(moves.at(-1).a, '4.000');
  let running = 0;
  for (const m of moves) { assert.equal(Number(m.b), running, `antes de seq ${m.sequence}`); running = Number(m.a); }
  assert.ok(moves.every(m => m.type === 'OPENING_STOCK' || m.reason), 'cada ajuste tiene motivo');

  // 10) Conciliación de solo lectura: sin filas = cadenas íntegras y saldos iguales al historial
  const recon = await pool.query(readFileSync(resolve(backend, '..', 'database', 'verificacion_conciliacion.sql'), 'utf8'));
  assert.equal(recon.rows.length, 0, 'la conciliación debe quedar limpia: ' + JSON.stringify(recon.rows));

  console.log(JSON.stringify({ evento: event, stockFinal: await stock(), movimientos: moves.length, conciliacion: 'sin filas', pruebasOk: true }, null, 2));
} finally {
  if (server.listening) await new Promise(r => server.close(r));
  await pool.end();
}
