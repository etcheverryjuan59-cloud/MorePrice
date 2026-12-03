import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Prueba end-to-end de clientes y proveedores contra PostgreSQL real.
const backend = process.env.MORE_PRICE_BACKEND || resolve(import.meta.dirname);
const requireBackend = createRequire(join(backend, 'package.json'));
const pg = requireBackend('pg');
const { createApplicationServer, hashUserPassword } = await import(pathToFileURL(join(backend, 'auth-http.ts')));
const port = Number(process.env.MORE_PRICE_PGPORT);
assert(port > 0 && port !== 5432, 'Usar un clúster de prueba aislado');
const pool = new pg.Pool({ host: '127.0.0.1', port, database: 'more_price_test',
  user: process.env.MORE_PRICE_PGUSER, password: process.env.MORE_PRICE_TEST_PASSWORD, connectionTimeoutMillis: 10000 });
if(process.env.MORE_PRICE_HTTP_DATABASE_URL){
 const target=new URL(process.env.MORE_PRICE_HTTP_DATABASE_URL);
 assert.equal(target.hostname,'127.0.0.1');assert.equal(Number(target.port),port);assert.equal(target.pathname,'/more_price_test');
}
const httpPool = process.env.MORE_PRICE_HTTP_DATABASE_URL ? new pg.Pool({connectionString:process.env.MORE_PRICE_HTTP_DATABASE_URL}) : pool;
const prefix = 'MP-CAT-' + randomBytes(5).toString('hex');
const origin = 'https://more-price.example.invalid';
const server = createApplicationServer({ pool: httpPool, origin, onError: () => {} });
const users = {};

async function fixture() {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    for (const [role, isPlatform] of [['PLATFORM', true], ['PLAIN', false]]) {
      const email = (prefix + '-' + role).toLowerCase() + '@example.invalid';
      const password = randomBytes(22).toString('base64url');
      const { salt, hash } = await hashUserPassword(password);
      const { rows } = await db.query('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id', [email, role]);
      await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)', [rows[0].id, salt, hash]);
      if (isPlatform) await db.query('INSERT INTO more_price.platform_admins (user_id) VALUES ($1)', [rows[0].id]);
      users[role] = { userId: rows[0].id, email, password };
    }
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  finally { db.release(); }
}

try {
  await fixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, cookie, body, key) => {
    const headers = { origin };
    if (cookie) headers.cookie = cookie;
    if (key) headers['idempotency-key'] = key;
    if (body) headers['content-type'] = 'application/json';
    return fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  };
  for (const role of ['PLATFORM', 'PLAIN']) {
    const login = await call('POST', '/auth/login', null, { email: users[role].email, password: users[role].password });
    assert.equal(login.status, 200, `login ${role}`);
    users[role].cookie = login.headers.get('set-cookie').split(';')[0];
  }
  const P = users.PLATFORM.cookie;
  const customer = (over = {}) => ({ documentType: 'CI', document: randomUUID().slice(0, 8), name: 'Cliente QA', email: 'cliente@example.invalid', ...over });
  const supplier = (over = {}) => ({ name: 'Proveedor QA', legalName: 'Proveedor QA SA', document: '21' + randomBytes(5).toString('hex').replace(/[a-f]/g, '1').slice(0, 10), address: 'Calle Ejemplo 1', email: 'prov@example.invalid', contact: 'Ana QA', ...over });

  // 1) Solo administradores de plataforma escriben catálogos
  assert.equal((await call('POST', '/catalog/customers', users.PLAIN.cookie, customer(), randomUUID())).status, 403, 'usuario común no crea clientes');
  assert.equal((await call('POST', '/catalog/suppliers', users.PLAIN.cookie, supplier(), randomUUID())).status, 403, 'usuario común no crea proveedores');

  // 2) Alta de cliente y auditoría con estado posterior
  const c1 = customer({ document: 'DOC-' + prefix.slice(-6), name: 'Cliente Uno' });
  const k1 = randomUUID();
  const r1 = await call('POST', '/catalog/customers', P, c1, k1);
  assert.equal(r1.status, 200);
  const created = await r1.json();
  assert.equal(created.replayed, false);
  const { rows: [aud] } = await pool.query("SELECT action, metadata FROM more_price.audit_log WHERE entity_id=$1 AND action='CUSTOMER_CREATED'", [created.id]);
  assert.ok(aud, 'el alta queda auditada');
  assert.equal(aud.metadata.after.name, 'Cliente Uno');
  assert.equal(aud.metadata.before, null);

  // 3) Reintento con la misma clave y el mismo contenido: mismo resultado, sin duplicar
  const r1b = await call('POST', '/catalog/customers', P, c1, k1);
  assert.equal(r1b.status, 200);
  const replay = await r1b.json();
  assert.equal(replay.id, created.id);
  assert.equal(replay.replayed, true);
  const { rows: [n1] } = await pool.query('SELECT count(*)::int AS n FROM more_price.customers WHERE document=$1', [c1.document]);
  assert.equal(n1.n, 1, 'no se duplica el cliente');

  // 4) Misma clave con otro contenido: rechazada
  assert.equal((await call('POST', '/catalog/customers', P, { ...c1, name: 'Otro nombre' }, k1)).status, 409);

  // 5) Mismo documento con otra clave: rechazado
  assert.equal((await call('POST', '/catalog/customers', P, { ...c1, name: 'Cliente Duplicado' }, randomUUID())).status, 409, 'documento repetido');

  // 6) Validaciones
  assert.equal((await call('POST', '/catalog/customers', P, customer({ name: '   ' }), randomUUID())).status, 400, 'nombre vacío');
  assert.equal((await call('POST', '/catalog/customers', P, customer({ documentType: 'XX' }), randomUUID())).status, 400, 'tipo de documento inválido');
  assert.equal((await call('POST', '/catalog/customers', P, customer({ email: 'sin-arroba' }), randomUUID())).status, 400, 'email inválido');
  assert.equal((await call('POST', '/catalog/customers', P, customer({ name: 'x'.repeat(201) }), randomUUID())).status, 400, 'nombre demasiado largo');
  assert.equal((await call('POST', '/catalog/customers', P, customer({ status: 'BORRADO' }), randomUUID())).status, 400, 'estado inválido');
  assert.equal((await call('POST', '/catalog/customers', P, customer(), undefined)).status, 400, 'sin clave de idempotencia');

  // 7) Carrera: dos altas simultáneas con la misma clave y el mismo contenido crean un solo cliente
  const raceKey = randomUUID();
  const raceDoc = customer({ document: 'RACE-' + prefix.slice(-6), name: 'Cliente Carrera' });
  const race = await Promise.all([call('POST', '/catalog/customers', P, raceDoc, raceKey), call('POST', '/catalog/customers', P, raceDoc, raceKey)]);
  assert.deepEqual(race.map(r => r.status), [200, 200]);
  const raceIds = (await Promise.all(race.map(r => r.json()))).map(j => j.id);
  assert.equal(raceIds[0], raceIds[1], 'la carrera devuelve el mismo cliente');
  const { rows: [nr] } = await pool.query('SELECT count(*)::int AS n FROM more_price.customers WHERE document=$1', [raceDoc.document]);
  assert.equal(nr.n, 1);

  // 8) Actualización con estado anterior y posterior
  const up = await call('PUT', '/catalog/customers/' + created.id, P, { ...c1, name: 'Cliente Uno Editado', phone: '099000000' }, randomUUID());
  assert.equal(up.status, 200);
  const { rows: [au] } = await pool.query("SELECT metadata FROM more_price.audit_log WHERE entity_id=$1 AND action='CUSTOMER_UPDATED' ORDER BY occurred_at DESC LIMIT 1", [created.id]);
  assert.equal(au.metadata.before.name, 'Cliente Uno');
  assert.equal(au.metadata.after.name, 'Cliente Uno Editado');

  // 9) Baja: se cambia el estado, no se borra
  const down = await call('PUT', '/catalog/customers/' + created.id, P, { ...c1, name: 'Cliente Uno Editado', status: 'INACTIVO' }, randomUUID());
  assert.equal(down.status, 200);
  const { rows: [st] } = await pool.query('SELECT status FROM more_price.customers WHERE id=$1', [created.id]);
  assert.equal(st.status, 'INACTIVE');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM more_price.customers WHERE id=$1', [created.id])).rows[0].n, 1, 'la baja no borra');

  // 10) Actualizar a un documento que ya tiene otro cliente: rechazado
  const other = await call('POST', '/catalog/customers', P, customer({ document: 'OTRO-' + prefix.slice(-6) }), randomUUID());
  assert.equal(other.status, 200);
  assert.equal((await call('PUT', '/catalog/customers/' + created.id, P, { ...c1, document: 'OTRO-' + prefix.slice(-6) }, randomUUID())).status, 409);

  // 11) Proveedores: alta completa, RUT único, faltan datos obligatorios
  const s1 = supplier({ document: '21' + prefix.replace(/\D/g, '').padEnd(10, '7').slice(0, 10) });
  const sr = await call('POST', '/catalog/suppliers', P, s1, randomUUID());
  assert.equal(sr.status, 200, 'proveedor completo');
  assert.equal((await call('POST', '/catalog/suppliers', P, supplier({ document: s1.document }), randomUUID())).status, 409, 'RUT repetido');
  assert.equal((await call('POST', '/catalog/suppliers', P, { ...s1, document: undefined, contact: undefined }, randomUUID())).status, 400, 'sin RUT ni contacto');
  assert.equal((await call('POST', '/catalog/suppliers', P, { ...s1, document: '99X', legalName: undefined }, randomUUID())).status, 400, 'sin razón social');
  assert.equal((await call('POST', '/catalog/suppliers', P, { ...s1, address: '' }, randomUUID())).status, 400, 'sin dirección');
  assert.equal((await call('POST', '/catalog/suppliers', P, { ...s1, email: 'nope' }, randomUUID())).status, 400, 'email de proveedor inválido');

  // 12) Ruta desconocida y método incorrecto
  assert.equal((await call('GET', '/catalog/customers', P)).status, 405, 'GET no permitido en escritura');
  assert.equal((await call('POST', '/catalog/customers/' + created.id, P, c1, randomUUID())).status, 405, 'POST con id no permitido');
  assert.equal((await call('PUT', '/catalog/customers/' + randomUUID(), P, c1, randomUUID())).status, 404, 'cliente inexistente');

  // 13) Auditoría completa: cada alta o cambio tiene estado anterior y posterior coherentes
  const { rows: trail } = await pool.query('SELECT action, metadata FROM more_price.audit_log WHERE entity_id=$1 ORDER BY occurred_at', [created.id]);
  assert.deepEqual(trail.map(t => t.action), ['CUSTOMER_CREATED', 'CUSTOMER_UPDATED', 'CUSTOMER_UPDATED']);

  console.log(JSON.stringify({ clienteAuditado: created.id, proveedor: sr.status, pruebasOk: true }, null, 2));
} finally {
  if (server.listening) await new Promise(r => server.close(r));
  if (httpPool !== pool) await httpPool.end();
  await pool.end();
}
