import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createLocalPool } from './local-pool.mjs';
import { createApplicationServer, setUserPassword } from './auth-http.ts';

const pool = createLocalPool();
const code = 'MP-READ-' + randomBytes(6).toString('hex');
const email = code.toLowerCase() + '@example.invalid';
const password = randomBytes(24).toString('base64url');
const origin = 'https://more-price.example.invalid';
let server;

async function fixture() {
  const db = await pool.connect();
  const one = async (sql, args) => (await db.query(sql, args)).rows[0].id;
  try {
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'more_price_test');
    await db.query('BEGIN');
    const actor = await one("INSERT INTO more_price.users (email,display_name) VALUES ($1,'Operador de prueba') RETURNING id", [email]);
    const event = await one("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [code, actor]);
    const other = await one("INSERT INTO more_price.events (code,name,created_by) VALUES ($1,$1,$2) RETURNING id", [code+'-B', actor]);
    await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [event, actor]);
    const account = await one("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja','CASH') RETURNING id", [event]);
    await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)', [event, account]);
    const product = await one("INSERT INTO more_price.products (sku,name) VALUES ($1,'Bebida') RETURNING id", [code]);
    await db.query("INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100.0001)", [event,product]);
    await db.query('COMMIT');
    return { actor, event, other, account, product };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

try {
  const { actor, event, other, account, product } = await fixture();
  await setUserPassword(pool, actor, password);
  server = createApplicationServer({ pool, origin, onError:console.error });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const get = (path) => fetch(base + path, { headers: cookie ? {cookie} : {} });
  const post = (path, body, headers = {}) => fetch(base + path, {
    method:'POST', headers:{origin,'content-type':'application/json', ...(cookie ? {cookie} : {}), ...headers},
    body:JSON.stringify(body),
  });
  assert.equal((await get('/events')).status, 401);
  const login = await post('/auth/login', {email,password});
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];
  const list = await get('/events');
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).events, [{ id:event, name:code, status:'ACTIVE',
    currency:'UYU', role:'ADMIN', startsAt:null, endsAt:null }]);
  assert.equal((await get('/events/'+other+'/catalog')).status,403);
  const catalogPath = '/events/'+event+'/catalog';
  const ledgerPath = '/events/'+event+'/ledger?productId='+product+'&accountId='+account;
  assert.equal((await get('/events/'+event+'/ledger?productId='+randomUUID()+'&accountId='+account)).status,404);
  const initial = await (await get(catalogPath)).json();
  assert.equal(initial.userId,actor);
  assert.deepEqual(initial.summary, {byCurrency:[],recentSales:[]});
  const receipt = await post('/events/'+event+'/inventory/receipts',
    {productId:product,quantity:'5.000',reason:'Ingreso de prueba'}, {'idempotency-key':'receipt'});
  assert.equal(receipt.status,200);
  const receiptResult = await receipt.json();
  const salePath = '/events/'+event+'/sales/cash';
  const order = {items:[{productId:product,quantity:'2'}],amount:'200.0002',currency:'UYU',accountId:account};
  const purchase = await post(salePath, order, {'idempotency-key':'sale'});
  assert.equal(purchase.status,200);
  const sale = await purchase.json();
  const {summary, products, accounts} = await (await get(catalogPath)).json();
  assert.deepEqual(summary.byCurrency,[{currency:'UYU',salesCount:'1',salesAmount:'200.0002'}]);
  assert.equal(accounts[0].balance,'200.0002');
  assert.equal(products[0].quantity,'3.000');
  assert.equal(products[0].soldQuantity,'2.000');
  assert.equal(summary.recentSales.length,1);
  assert.equal(summary.recentSales[0].saleId,sale.saleId);
  assert.equal(summary.recentSales[0].operationId,sale.operationId);
  assert.equal(summary.recentSales[0].user,'Operador de prueba');
  assert.deepEqual(summary.recentSales[0].items,[{name:'Bebida',productId:product,quantity:'2.000'}]);
  const ledger = await (await get(ledgerPath)).json();
  assert.deepEqual(ledger.inventory.map(row=>row.after),['5.000','3.000']);
  assert.equal(ledger.inventory[0].reason,'Ingreso de prueba');
  assert.equal(ledger.inventory[1].previousMovementId,receiptResult.movementId);
  assert.deepEqual(ledger.state.inventory,{quantity:'3.000',version:'2',lastMovementId:ledger.inventory[1].id});
  assert.deepEqual(ledger.state.cash,{balance:'200.0002',version:'1',lastMovementId:ledger.cash[0].id});
  for (const status of ['CLOSED','CANCELLED']) {
    await pool.query('UPDATE more_price.events SET status=$1 WHERE id=$2', [status,event]);
    const replay = await post(salePath, order, {'idempotency-key':'sale'});
    assert.equal(replay.status,200);
    assert.deepEqual(await replay.json(),sale);
    const rejected = await post(salePath, order, {'idempotency-key':'new-'+status});
    assert.equal(rejected.status,409);
    const stockAfter = await (await get(ledgerPath)).json();
    assert.deepEqual(stockAfter.state,ledger.state);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM more_price.operations WHERE event_id=$1 AND type=$2',[event,'SALE'])).rows[0].count,1);
  }
  assert.equal((await post('/auth/logout',{})).status,204);
  assert.equal((await get(catalogPath)).status,401);
  console.log(JSON.stringify({ event, sale:sale.operationId, stock:ledger.state.inventory.quantity,
    cash:ledger.state.cash.balance, eventList:'membership only', ledger:'linked', logout:'revoked' }));
} finally {
  if (server?.listening) await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
