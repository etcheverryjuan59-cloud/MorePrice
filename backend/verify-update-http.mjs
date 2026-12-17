import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createLocalPool } from './local-pool.mjs';
import { createApplicationServer, setUserPassword } from './auth-http.ts';

let server, db, realPool;
try {
 realPool = createLocalPool();
 delete process.env.MORE_PRICE_TEST_PASSWORD;
 db=await realPool.connect();
 const {rows:[target]}=await db.query('SELECT current_database() AS db');
 assert.equal(target.db,'more_price_test');
 await db.query('BEGIN');
 const one=async (sql,args)=>(await db.query(sql,args)).rows[0].id;
 const code='MP-ZIP-'+randomBytes(6).toString('hex');
 const email=code.toLowerCase()+'@example.invalid';
 const password=randomBytes(20).toString('base64url');
 const actor=await one('INSERT INTO more_price.users (email,display_name) VALUES ($1,$2) RETURNING id',[email,'Operador ficticio']);
 const event=await one("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,'Prueba ZIP','ACTIVE',$2) RETURNING id",[code,actor]);
 await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'OPERATOR')",[event,actor]);
 const product=await one("INSERT INTO more_price.products (sku,name) VALUES ($1,'Gin tonic') RETURNING id",[code]);
 await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,280)',[event,product]);
 const account=await one("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja de prueba','CASH') RETURNING id",[event]);
 await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)',[event,account]);
 const opening=await one("INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening') RETURNING id",[event,actor]);
 const movement=await one(`INSERT INTO more_price.inventory_movements
 (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
 VALUES ($1,$2,$3,$4,'OPENING_STOCK',24,0,24,1,now()) RETURNING id`,[opening,event,product,actor]);
 await db.query('INSERT INTO more_price.inventory_states(event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,24,1,$3)',[event,product,movement]);
 // A single connection keeps all fixture and application writes inside the test rollback.
 const pool={async connect(){return {release(){},async query(sql,args){
   if(sql.startsWith('BEGIN')) return db.query('SAVEPOINT mp_test_operation');
   if(sql==='COMMIT') return db.query('RELEASE SAVEPOINT mp_test_operation');
   if(sql==='ROLLBACK') {await db.query('ROLLBACK TO SAVEPOINT mp_test_operation');return db.query('RELEASE SAVEPOINT mp_test_operation');}
   return db.query(sql,args);
 }}}};
 await setUserPassword(pool,actor,password);
 const origin='https://more-price.example.invalid';
 server=createApplicationServer({pool,origin,onError:console.error});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const get=(path,cookie)=>fetch(url+path,{headers:cookie?{cookie}:{}});
 const post=(path,body,headers={})=>fetch(url+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
 // This server handles the API only. The UI test requests /app from backend/start.mjs.
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(config.rewrites.find(r=>r.source==='/app')?.destination,'/index.html');
 assert.match(await readFile(new URL('../public/index.html',import.meta.url),'utf8'),/<title>Tuki\b/);
 const catalog='/events/'+event+'/catalog';
 assert.equal((await get(catalog)).status,401);
 const login=await post('/auth/login',{email,password});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const before=await (await get(catalog,cookie)).json();
 assert.equal(before.products[0].quantity,'24.000');
 assert.equal(before.accounts[0].balance,'0.0000');
 const sale=await post('/events/'+event+'/sales/cash',{accountId:account,currency:'UYU',amount:'560',items:[{productId:product,quantity:'2'}]},{cookie,'idempotency-key':'zip-review'});
 assert.equal(sale.status,200);
 const confirmed=await sale.json();
 const after=await (await get(catalog,cookie)).json();
 assert.equal(after.products[0].quantity,'22.000');
 assert.equal(after.accounts[0].balance,'560.0000');
 const ledger=await (await get('/events/'+event+'/ledger?productId='+product+'&accountId='+account,cookie)).json();
 assert.deepEqual(ledger.inventory.map(m=>m.after),['24.000','22.000']);
 assert.equal(ledger.inventory.at(-1).operationId,confirmed.operationId);
 assert.equal(ledger.cash[0].operationId,confirmed.operationId);
 const {rows:[actual]}=await db.query(`SELECT
   (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) AS sales,
   (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) AS payments,
   (SELECT quantity::text FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2) AS stock,
   (SELECT balance::text FROM more_price.financial_states WHERE account_id=$3) AS cash`,[event,product,account]);
 assert.deepEqual(actual,{sales:1,payments:1,stock:'22.000',cash:'560.0000'});
 console.log('OK conectada: login, catálogo, venta y trazabilidad', JSON.stringify(actual));
 await new Promise(resolve=>server.close(resolve));
 server=null;
 await db.query('ROLLBACK');
 const {rows:[rolledBack]}=await db.query('SELECT count(*)::int AS events FROM more_price.events WHERE id=$1',[event]);
 assert.equal(rolledBack.events,0);
 console.log('OK ROLLBACK: datos ficticios descartados');
} finally {
 if(server?.listening) await new Promise(resolve=>server.close(resolve));
 if(db){await db.query('ROLLBACK');db.release();}
 if(realPool)await realPool.end();
}
