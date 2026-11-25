import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
import { createLocalPool } from './local-pool.mjs';
import { createApplicationServer, setUserPassword } from './auth-http.ts';

const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
let server, db, realPool;
try {
 const context = await browser.newContext({viewport:{width:1280,height:850}});
 await context.route('**/*', route => /^https?:\/\/127\.0\.0\.1:/.test(route.request().url()) || route.request().url().startsWith('file:')
   ? route.continue() : route.abort());
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(new URL('../../demo/more-price-prototipo.html#venta',import.meta.url).href);
 const gin=page.getByRole('button',{name:/Gin tonic/});
 await gin.click();
 await gin.click();
 await page.getByRole('button',{name:/Cobrar.*560/}).click();
 await page.getByRole('status').filter({hasText:/confirmada.*560/}).waitFor();
 await page.getByRole('button',{name:/Gin tonic.*22 disponibles/}).waitFor();
 await page.getByRole('link',{name:'Trazabilidad'}).click();
 await page.getByText('Historial coherente.',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Desborde horizontal en celular');
 assert.deepEqual(errors,[]);
 console.log('OK visual: venta 560, stock 24→22, historial coherente y vista móvil 390 px');

 if (!process.env.MORE_PRICE_TEST_PASSWORD) returnWithoutDatabase();
 else {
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
 const app=server.listeners('request')[0];
 server.removeListener('request',app);
 server.on('request',(req,res)=>{
   // Adapt the local test origin only. Browser's loopback trust allows Secure cookies.
   if(req.headers.origin==='http://127.0.0.1:'+server.address().port) req.headers.origin=origin;
   app(req,res);
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 await page.setViewportSize({width:1280,height:850});
 const failed=[];
 page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('/catalog')) failed.push(r.status()+' '+r.url())});
 await page.goto(url+'/app?evento='+event+'#venta');
 await page.getByLabel('Correo').fill(email);
 await page.getByLabel('Contraseña').fill(password);
 await page.getByRole('button',{name:'Entrar'}).click();
 const liveGin=page.getByRole('button',{name:/Gin tonic/});
 await liveGin.click();
 await liveGin.click();
 await page.getByRole('button',{name:/Cobrar.*560/}).click();
 await page.getByRole('status').filter({hasText:/Venta confirmada.*560/}).waitFor();
 await page.getByRole('button',{name:/Gin tonic.*22 disponibles/}).waitFor();
 await page.getByRole('link',{name:'Trazabilidad'}).click();
 await page.getByText('Historial coherente.',{exact:true}).waitFor();
 assert.deepEqual(failed,[]);
 assert.deepEqual(errors,[]);
 const {rows:[actual]}=await db.query(`SELECT
   (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) AS sales,
   (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) AS payments,
   (SELECT quantity::text FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2) AS stock,
   (SELECT balance::text FROM more_price.financial_states WHERE account_id=$3) AS cash`,[event,product,account]);
 assert.deepEqual(actual,{sales:1,payments:1,stock:'22.000',cash:'560.0000'});
 console.log('OK conectada: login, catálogo, venta y trazabilidad', JSON.stringify(actual));
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
 server=null;
 await db.query('ROLLBACK');
 const {rows:[rolledBack]}=await db.query('SELECT count(*)::int AS events FROM more_price.events WHERE id=$1',[event]);
 assert.equal(rolledBack.events,0);
 console.log('OK ROLLBACK: datos ficticios descartados');
 }
} finally {
 await browser.close();
 if(server?.listening) await new Promise(resolve=>server.close(resolve));
 if(db){await db.query('ROLLBACK');db.release();}
 if(realPool)await realPool.end();
}
function returnWithoutDatabase(){ console.log('Base pendiente de autenticación'); }
