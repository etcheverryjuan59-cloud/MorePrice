import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Prueba end-to-end de productos (catálogo global) y precios por evento, contra PostgreSQL real.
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
const prefix = 'MP-PRD-' + randomBytes(5).toString('hex');
const origin = 'https://more-price.example.invalid';
const server = createApplicationServer({ pool: httpPool, origin, onError: () => {} });
const users = {};
let event, closedEvent;

async function fixture() {
  const db = await pool.connect();
  const id = async (sql, values) => (await db.query(sql, values)).rows[0].id;
  try {
    await db.query('BEGIN');
    for (const [role, isPlatform] of [['PLATFORM', true], ['EVENT_ADMIN', false], ['OPERATOR', false]]) {
      const email = (prefix + '-' + role).toLowerCase() + '@example.invalid';
      const password = randomBytes(22).toString('base64url');
      const { salt, hash } = await hashUserPassword(password);
      const userId = await id('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id', [email, role]);
      await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)', [userId, salt, hash]);
      if (isPlatform) await db.query('INSERT INTO more_price.platform_admins (user_id) VALUES ($1)', [userId]);
      users[role] = { userId, email, password };
    }
    event = await id("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [prefix, users.PLATFORM.userId]);
    closedEvent = await id("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'CLOSED',$2) RETURNING id", [prefix + '-C', users.PLATFORM.userId]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [event, users.EVENT_ADMIN.userId]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'OPERATOR')", [event, users.OPERATOR.userId]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [closedEvent, users.EVENT_ADMIN.userId]);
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
  for (const role of ['PLATFORM', 'EVENT_ADMIN', 'OPERATOR']) {
    const login = await call('POST', '/auth/login', null, { email: users[role].email, password: users[role].password });
    assert.equal(login.status, 200, `login ${role}`);
    users[role].cookie = login.headers.get('set-cookie').split(';')[0];
  }
  const P = users.PLATFORM.cookie, A = users.EVENT_ADMIN.cookie, O = users.OPERATOR.cookie;
  const product = (over = {}) => ({ sku: 'sku-' + randomUUID().slice(0, 8), name: 'Agua mineral 500 ml', unit: 'UNIT', ...over });

  // ---- Productos (catálogo global) ----
  assert.equal((await call('POST', '/catalog/products', A, product(), randomUUID())).status, 403, 'administrador de evento no crea productos globales');
  const p1 = product({ sku: 'agua-' + prefix.slice(-6) });
  for (const taxRate of [false, [], [22], '   ', '0x0', '1e1', {}]) {
    const invalid = await call('POST', '/catalog/products', P, product({ ...p1, taxRate }), randomUUID());
    assert.equal(invalid.status, 400, 'No convertir a IVA ' + JSON.stringify(taxRate));
  }
  const k1 = randomUUID();
  const r1 = await call('POST', '/catalog/products', P, p1, k1);
  assert.equal(r1.status, 200);
  const prod = await r1.json();
  assert.equal(prod.replayed, false);
  const { rows: [row1] } = await pool.query('SELECT sku, tax_rate::text AS t, status FROM more_price.products WHERE id=$1', [prod.id]);
  assert.equal(row1.sku, p1.sku.toUpperCase(), 'el código se guarda en mayúsculas');
  assert.equal(row1.t, '22.00', 'IVA 22 por defecto');
  assert.equal(row1.status, 'ACTIVE');

  const again = await call('POST', '/catalog/products', P, p1, k1);
  assert.equal((await again.json()).id, prod.id, 'reintento con la misma clave no duplica');
  assert.equal((await call('POST', '/catalog/products', P, { ...p1, name: 'Otro' }, k1)).status, 409, 'misma clave, otro contenido');
  assert.equal((await call('POST', '/catalog/products', P, { ...p1, sku: p1.sku.toLowerCase() }, randomUUID())).status, 409, 'código repetido sin distinguir mayúsculas');
  assert.equal((await call('POST', '/catalog/products', P, product({ taxRate: 21 }), randomUUID())).status, 400, 'IVA 21 no existe en Uruguay');
  assert.equal((await call('POST', '/catalog/products', P, { ...p1, sku: 'x-' + randomUUID().slice(0, 6), name: '  ' }, randomUUID())).status, 400, 'nombre vacío');
  assert.equal((await call('POST', '/catalog/products', P, product({ sku: 'otro-' + prefix }), undefined)).status, 400, 'sin clave de idempotencia');

  const upd = await call('PUT', '/catalog/products/' + prod.id, P, { ...p1, name: 'Agua mineral 1 L', taxRate: 10 }, randomUUID());
  assert.equal(upd.status, 200);
  const { rows: [au] } = await pool.query("SELECT metadata FROM more_price.audit_log WHERE entity_id=$1 AND action='PRODUCT_UPDATED' ORDER BY occurred_at DESC LIMIT 1", [prod.id]);
  assert.equal(au.metadata.before.name, 'Agua mineral 500 ml');
  assert.equal(au.metadata.after.name, 'Agua mineral 1 L');

  const quit = await call('PUT', '/catalog/products/' + prod.id, P, { ...p1, name: 'Agua mineral 1 L', taxRate: 10, status: 'INACTIVO' }, randomUUID());
  assert.equal(quit.status, 200);
  assert.equal((await pool.query('SELECT status FROM more_price.products WHERE id=$1', [prod.id])).rows[0].status, 'INACTIVE', 'quitar = dar de baja');

  // ---- Precios por evento ----
  const activeProd = await call('POST', '/catalog/products', P, product({ sku: 'bebida-' + prefix.slice(-6) }), randomUUID());
  const ap = (await activeProd.json()).id;
  const priceUrl = (p) => '/events/' + event + '/prices/' + p;
  assert.equal((await call('PUT', priceUrl(ap), O, { salePrice: '100', currency: 'UYU' }, randomUUID())).status, 403, 'operador no fija precios');
  assert.equal((await call('PUT', priceUrl(ap), P, { salePrice: '100', currency: 'UYU' }, randomUUID())).status, 403, 'administrador de plataforma no reemplaza al de evento');

  const pk1 = randomUUID();
  const pr1 = await call('PUT', priceUrl(ap), A, { salePrice: '100', currency: 'UYU' }, pk1);
  assert.equal(pr1.status, 200);
  const set1 = await pr1.json();
  assert.equal(Number(set1.salePrice), 100);
  assert.equal(set1.currency, 'UYU');
  assert.equal(set1.status, 'ACTIVE');

  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: '100', currency: 'UYU' }, pk1)).status, 200, 'reintento idéntico');
  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: '120', currency: 'UYU' }, pk1)).status, 409, 'misma clave, otro precio');

  const pr2 = await call('PUT', priceUrl(ap), A, { salePrice: '120', currency: 'UYU' }, randomUUID());
  assert.equal(pr2.status, 200);
  const { rows: [pa] } = await pool.query("SELECT metadata FROM more_price.audit_log WHERE entity_id=$1 AND action='PRICE_SET' AND event_id=$2 ORDER BY occurred_at DESC LIMIT 1", [ap, event]);
  assert.equal(Number(pa.metadata.before.sale_price), 100, 'auditoría: precio anterior');
  assert.equal(Number(pa.metadata.after.sale_price), 120, 'auditoría: precio posterior');

  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: '-5', currency: 'UYU' }, randomUUID())).status, 400, 'precio negativo');
  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: '1.23456', currency: 'UYU' }, randomUUID())).status, 400, 'más de 4 decimales');
  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: '10', currency: 'EUR' }, randomUUID())).status, 400, 'moneda no admitida');
  assert.equal((await call('PUT', priceUrl(ap), A, { salePrice: 'abc', currency: 'UYU' }, randomUUID())).status, 400, 'precio no numérico');

  // Producto dado de baja en el catálogo: no se puede volver a activar en un evento
  assert.equal((await call('PUT', priceUrl(prod.id), A, { salePrice: '50', currency: 'UYU' }, randomUUID())).status, 409, 'producto dado de baja no se asigna');
  assert.equal((await call('PUT', priceUrl(randomUUID()), A, { salePrice: '50', currency: 'UYU' }, randomUUID())).status, 404, 'producto inexistente');

  // Evento cerrado: no admite cambios
  assert.equal((await call('PUT', '/events/' + closedEvent + '/prices/' + ap, A, { salePrice: '50', currency: 'UYU' }, randomUUID())).status, 409, 'evento cerrado no admite cambios de precio');

  // Quitar del evento: estado INACTIVO, sin borrar la fila
  const off = await call('PUT', priceUrl(ap), A, { salePrice: '120', currency: 'UYU', status: 'INACTIVO' }, randomUUID());
  assert.equal(off.status, 200);
  const { rows: [ep] } = await pool.query('SELECT status FROM more_price.event_products WHERE event_id=$1 AND product_id=$2', [event, ap]);
  assert.equal(ep.status, 'INACTIVE');

  // Carrera: dos cambios simultáneos de precio con claves distintas quedan serializados y auditados
  const race = await Promise.all([call('PUT', priceUrl(ap), A, { salePrice: '130', currency: 'UYU' }, randomUUID()), call('PUT', priceUrl(ap), A, { salePrice: '140', currency: 'UYU' }, randomUUID())]);
  assert.deepEqual(race.map(r => r.status), [200, 200]);
  const { rows: [ra] } = await pool.query("SELECT count(*)::int AS n FROM more_price.audit_log WHERE entity_id=$1 AND action='PRICE_SET' AND event_id=$2", [ap, event]);
  assert.ok(ra.n >= 4, 'cada cambio queda auditado');

  console.log(JSON.stringify({ productoGlobal: prod.id, pruebasOk: true }, null, 2));
} finally {
  if (server.listening) await new Promise(r => server.close(r));
  if (httpPool !== pool) await httpPool.end();
  await pool.end();
}
