import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Run against a disposable local PostgreSQL 18 database with migrated tables.
// When installed in backend/, no override is needed. An external runner can
// point MORE_PRICE_BACKEND at the backend directory being tested.
const backend = process.env.MORE_PRICE_BACKEND || resolve(import.meta.dirname);
const requireBackend = createRequire(join(backend, 'package.json'));
const pg = requireBackend('pg');
const { createApplicationServer, hashUserPassword } =
  await import(pathToFileURL(join(backend, 'auth-http.ts')));
const port = Number(process.env.MORE_PRICE_PGPORT);
assert(port > 0 && port !== 5432, 'Use an isolated test cluster');
const pool = new pg.Pool({
  host: '127.0.0.1', port, database: 'more_price_test',
  user: process.env.MORE_PRICE_PGUSER,
  password: process.env.MORE_PRICE_TEST_PASSWORD,
  connectionTimeoutMillis: 10000,
});
const prefix = 'MP-QA-' + randomBytes(5).toString('hex');
const users = {};
let event, otherEvent, product, account;
let failCommit = false;
const injected = new Error('Fallo de prueba antes de COMMIT');
const serverErrors = [];
const testPool = {
  async connect() {
    const db = await pool.connect();
    return {
      release: error => db.release(error),
      async query(sql, args) {
        if (failCommit && sql === 'COMMIT') {
          failCommit = false;
          throw injected;
        }
        return db.query(sql, args);
      },
    };
  },
};
const origin = 'https://more-price.example.invalid';
const server = createApplicationServer({pool: testPool, origin, onError: error => serverErrors.push(error)});

async function fixture() {
  const db = await pool.connect();
  const id = async (sql, values) => (await db.query(sql, values)).rows[0].id;
  try {
    const info = (await db.query('SELECT current_database() db, inet_server_port() port, version()')).rows[0];
    assert.equal(info.db, 'more_price_test');
    assert.equal(info.port, port);
    assert.match(info.version, /^PostgreSQL 18\./);
    await db.query('BEGIN');
    for (const role of ['ADMIN', 'OPERATOR', 'VIEWER']) {
      const email = (prefix + '-' + role).toLowerCase() + '@example.invalid';
      const password = randomBytes(22).toString('base64url');
      const {salt,hash} = await hashUserPassword(password);
      const userId = await id('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id', [email, role]);
      await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)', [userId,salt,hash]);
      users[role] = {userId, email, password};
    }
    const admin = users.ADMIN.userId;
    await db.query('INSERT INTO more_price.platform_admins (user_id) VALUES ($1)', [admin]);
    event = await id("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [prefix, admin]);
    otherEvent = await id("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [prefix+'-other', admin]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [event,admin]);
    product = await id("INSERT INTO more_price.products (sku,name) VALUES ($1,'Agua mineral') RETURNING id",[prefix]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100)', [event,product]);
    account = await id("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja','CASH') RETURNING id",[event]);
    await db.query('INSERT INTO more_price.financial_states(event_id,account_id) VALUES ($1,$2)', [event,account]);
    const opening = await id("INSERT INTO more_price.operations(event_id,user_id,type,status,idempotency_key,reason) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening','Carga inicial de prueba') RETURNING id", [event,admin]);
    const movement = await id("INSERT INTO more_price.inventory_movements (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at) VALUES ($1,$2,$3,$4,'OPENING_STOCK',10,0,10,1,now()) RETURNING id", [opening,event,product,admin]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,10,1,$3)', [event,product,movement]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
async function snapshot() {
  const {rows:[row]} = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM more_price.operations WHERE event_id=$1 AND type='SALE') operations,
      (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) sales,
      (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) payments,
      (SELECT count(*)::int FROM more_price.financial_movements WHERE event_id=$1) cash_moves,
      (SELECT count(*)::int FROM more_price.inventory_movements WHERE event_id=$1) inventory_moves,
      (SELECT quantity::int FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2) stock,
      (SELECT balance::int FROM more_price.financial_states WHERE event_id=$1 AND account_id=$3) cash`, [event,product,account]);
  return row;
}
try {
  await fixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:'+server.address().port;
  async function request(path, method = 'GET', cookie, body, key) {
    const headers = {origin};
    if (cookie) headers.cookie = cookie;
    if (key) headers['idempotency-key'] = key;
    if (body) headers['content-type'] = 'application/json';
    return fetch(base+path, {method,headers,body:body ? JSON.stringify(body) : undefined});
  }
  for (const user of Object.values(users)) {
    const login = await request('/auth/login','POST',null,{email:user.email,password:user.password});
    assert.equal(login.status,200);
    user.cookie = login.headers.get('set-cookie').split(';')[0];
  }
  const {ADMIN:admin,OPERATOR:op,VIEWER:reader} = users;
  for (const role of ['OPERATOR','VIEWER']) {
    const assignment = await request('/admin/events/'+event+'/users/'+users[role].userId,'PUT',admin.cookie,{role});
    assert.equal(assignment.status,200);
  }
  const route = '/events/'+event;
  const saleBody = (quantity,amount) => ({accountId:account,currency:'UYU',amount:String(amount),items:[{productId:product,quantity:String(quantity)}]});
  const sell = (quantity,amount,key,user=op,eventId=event) => request('/events/'+eventId+'/sales/cash','POST',user.cookie,saleBody(quantity,amount),key);
  const initial = await snapshot();
  assert.deepEqual(initial, {operations:0,sales:0,payments:0,cash_moves:0,inventory_moves:1,stock:10,cash:0});
  assert.equal((await sell(2,200,randomUUID(),op,otherEvent)).status,403);
  assert.equal((await sell(2,200,randomUUID(),reader)).status,403);
  assert.equal((await request(route+'/inventory/receipts','POST',reader.cookie,{productId:product,quantity:'1',reason:'QA'},randomUUID())).status,403);
  assert.equal((await request('/admin/events/'+event+'/users/'+reader.userId,'PUT',reader.cookie,{role:'ADMIN'})).status,403);
  assert.deepEqual(await snapshot(),initial);
  assert.equal((await sell(2,1,randomUUID())).status,409);
  const failKey = randomUUID();
  failCommit = true;
  assert.equal((await sell(2,200,failKey)).status,500);
  assert.equal(failCommit,false);
  assert.deepEqual(serverErrors,[injected]);
  assert.deepEqual(await snapshot(),initial);
  const responses = await Promise.all([sell(2,200,failKey),sell(2,200,failKey)]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  const [first,retry] = await Promise.all(responses.map(r=>r.json()));
  assert.deepEqual(first,retry);
  assert.equal((await sell(1,100,failKey)).status,409);
  const after = await snapshot();
  assert.deepEqual(after,{operations:1,sales:1,payments:1,cash_moves:1,inventory_moves:2,stock:8,cash:200});
  // Stock insuficiente real: 9 unidades con importe correcto sobre stock 8 deben fallar sin alterar nada.
  assert.equal((await sell(9,900,randomUUID())).status,409);
  assert.deepEqual(await snapshot(),after);
  const ledger = await request(route+'/ledger?productId='+product+'&accountId='+account,'GET',reader.cookie);
  assert.equal(ledger.status,200);
  const details = await ledger.json();
  assert.deepEqual(details.inventory.map(r=>Number(r.after)),[10,8]);
  assert.equal(details.inventory.at(-1).operationId,first.operationId);
  assert.equal(details.cash[0].operationId,first.operationId);
  const conflict = await Promise.all([sell(5,500,randomUUID()),sell(5,500,randomUUID())]);
  assert.deepEqual(conflict.map(r=>r.status).sort(),[200,409]);
  const final = await snapshot();
  assert.deepEqual(final,{operations:2,sales:2,payments:2,cash_moves:2,inventory_moves:3,stock:3,cash:700});
  console.log(JSON.stringify({event,operation:first.operationId,after,concurrent:final,rollback:'HTTP 500 antes del COMMIT, estado intacto',reader:'GET 200, venta/reposición/asignación 403',crossEvent:403,changedKey:409},null,2));
} finally {
  if (server.listening) await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
