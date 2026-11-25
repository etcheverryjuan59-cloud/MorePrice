import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createLocalPool } from './local-pool.mjs';
import { createApplicationServer, setUserPassword } from './auth-http.ts';

const pool = createLocalPool();
delete process.env.MORE_PRICE_TEST_PASSWORD;

async function migrate() {
  const db = await pool.connect();
  try {
    const {rows:[state]} = await db.query(`
      SELECT current_database() AS db, to_regclass('more_price.user_credentials') AS credentials,
             to_regclass('more_price.sessions') AS sessions`);
    assert.equal(state.db,'more_price_test');
    if (!state.credentials && !state.sessions) {
      await db.query(await readFile(new URL('../database/more_price_migration_v0.3_auth.sql',import.meta.url),'utf8'));
      console.log('Migracion v0.3 aplicada en more_price_test');
    } else {
      assert(state.credentials && state.sessions, 'Migracion incompleta');
      console.log('Migracion v0.3 ya presente en more_price_test');
    }
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function prepareFixture(code) {
  const db = await pool.connect();
  try {
    assert.equal((await db.query('SELECT current_database() AS db')).rows[0].db, 'more_price_test');
    await db.query('BEGIN');
    const insertId = async (sql, args) => (await db.query(sql, args)).rows[0].id;
    const actor = await insertId('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id',
      [code.toLowerCase() + '@example.invalid', 'Operador ficticio']);
    const eventId = await insertId("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [code, actor]);
    await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'OPERATOR')", [eventId, actor]);
    const productId = await insertId('INSERT INTO more_price.products (sku,name) VALUES ($1,$1) RETURNING id', [code]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100)', [eventId, productId]);
    const accountId = await insertId("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja de prueba','CASH') RETURNING id", [eventId]);
    await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)', [eventId, accountId]);
    const opening = await insertId("INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening') RETURNING id", [eventId, actor]);
    const movement = await insertId(`
      INSERT INTO more_price.inventory_movements
        (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
      VALUES ($1,$2,$3,$4,'OPENING_STOCK',10,0,10,1,now()) RETURNING id`, [opening, eventId, productId, actor]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,10,1,$3)', [eventId, productId, movement]);
    await db.query('COMMIT');
    return { actor, eventId, productId, accountId };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}



const origin='https://more-price.example.invalid';
let server;
try {
  await migrate();
  const code='MP-AUTH-' + randomBytes(6).toString('hex');
  const {actor,eventId,productId,accountId}=await prepareFixture(code);
  const email=code.toLowerCase()+'@example.invalid';
  const password=randomBytes(24).toString('base64url');
  await setUserPassword(pool,actor,password);
  server=createApplicationServer({pool,origin,onError:console.error});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const post=(path,body,headers={})=>fetch(url+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
  const route='/events/'+eventId+'/sales/cash';
  const body={accountId,currency:'UYU',amount:'200',items:[{productId,quantity:'2'}]};
  const saleHeaders={'idempotency-key':'auth-sale'};
  assert.equal((await post(route,body,saleHeaders)).status,401);
  assert.equal((await post('/auth/login',{email,password:'wrong'})).status,401);
  assert.equal((await post('/auth/login',{email,password},{origin:'https://other.example.invalid'})).status,403);
  const login=await post('/auth/login',{email,password});
  assert.equal(login.status,200);
  assert.deepEqual(await login.json(),{userId:actor});
  const setCookie=login.headers.get('set-cookie');
  assert.match(setCookie,/^__Host-more_price_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict;/);
  const cookie=setCookie.split(';')[0];
  const sale=await post(route,body,{...saleHeaders,cookie});
  assert.equal(sale.status,200);
  const result=await sale.json();
  assert.equal(result.total,'200.0000');
  const retry=await post(route,body,{...saleHeaders,cookie});
  assert.equal(retry.status,200);
  assert.deepEqual(await retry.json(),result);
  const logout=await post('/auth/logout',{}, {cookie});
  assert.equal(logout.status,204);
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await post(route,body,{...saleHeaders,cookie})).status,401);
  const {rows:[stored]}=await pool.query(`
    SELECT (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) AS sales,
           (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) AS payments,
           (SELECT quantity::text FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2) AS stock,
           (SELECT balance::text FROM more_price.financial_states WHERE account_id=$3) AS cash,
           (SELECT count(*)::int FROM more_price.sessions WHERE user_id=$4 AND revoked_at IS NOT NULL) AS revoked,
           (SELECT count(*)::int FROM more_price.sessions WHERE user_id=$4 AND revoked_at IS NULL) AS active`,
    [eventId,productId,accountId,actor]);
  assert.deepEqual(stored,{sales:1,payments:1,stock:'8.000',cash:'200.0000',revoked:1,active:0});
  console.log(JSON.stringify({code,operationId:result.operationId,...stored}));
  console.log('OK: login, venta autenticada, reintento y revocacion verificados en PostgreSQL');
} catch(error) {
  console.error(error);
  process.exitCode=1;
} finally {
  if(server?.listening) await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
