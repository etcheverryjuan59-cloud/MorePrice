import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import pg from 'pg';
import { createApplicationServer, hashUserPassword } from './auth-http.ts';

// This test commits a uniquely named fictitious event to the isolated dev cluster.
// Check the port, current database and cluster name before any write.
const port = Number(process.env.MORE_PRICE_PGPORT || 55432);
if (port === 5432 || !process.env.MORE_PRICE_TEST_PASSWORD) throw new Error('Se requiere la conexión del entorno aislado');
const pool = new pg.Pool({
  host: '127.0.0.1', port, user: process.env.MORE_PRICE_PGUSER || 'mp_cluster_admin',
  database: 'more_price_test', password: process.env.MORE_PRICE_TEST_PASSWORD,
  connectionTimeoutMillis: 5000,
});
delete process.env.MORE_PRICE_TEST_PASSWORD;
const code = 'MP-E2E-' + randomBytes(6).toString('hex');
const evidence = process.env.MORE_PRICE_QA_DIR;
const webPort = Number(process.env.MORE_PRICE_QA_PORT || 18788);
const origin = 'http://127.0.0.1:' + webPort;
const serverErrors = [];
const server = createApplicationServer({ pool, origin, allowLoopbackHttp:true, onError:error=>serverErrors.push(error.message) });
let browser;

async function fixture() {
  const db = await pool.connect();
  const password = randomBytes(28).toString('base64url');
  const { salt, hash } = await hashUserPassword(password);
  const email = code.toLowerCase() + '@example.invalid';
  try {
    const { rows: [info] } = await db.query("SELECT current_database() AS db, inet_server_port() AS port, version()");
    assert.equal(info.db, 'more_price_test');
    assert.equal(info.port, port);
    assert.match(info.version, /^PostgreSQL 18\./);
    await db.query('BEGIN');
    const one = async (sql, args) => (await db.query(sql, args)).rows[0].id;
    const actor = await one('INSERT INTO more_price.users (email,display_name) VALUES ($1,$2) RETURNING id',[email,'Administración QA']);
    await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)',[actor,salt,hash]);
    const event = await one("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,'Barra de prueba','ACTIVE',$2) RETURNING id",[code,actor]);
    await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'ADMIN')",[event,actor]);
    const product = await one("INSERT INTO more_price.products (sku,name) VALUES ($1,'Gin tonic') RETURNING id",[code]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100.1001)',[event,product]);
    const account = await one("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja principal','CASH') RETURNING id",[event]);
    await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)',[event,account]);
    const opening = await one("INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,reason) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening','Carga ficticia') RETURNING id",[event,actor]);
    const move = await one(`INSERT INTO more_price.inventory_movements
      (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
      VALUES ($1,$2,$3,$4,'OPENING_STOCK',10,0,10,1,now()) RETURNING id`,[opening,event,product,actor]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,10,1,$3)',[event,product,move]);
    await db.query('COMMIT');
    return { event, actor, product, account, email, password };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function capture(page, name) {
  if (!evidence) return;
  await mkdir(evidence, { recursive:true });
  await page.screenshot({path:resolve(evidence, name + '.png'),fullPage:true});
}

try {
  const executablePath = [
    process.env.MORE_PRICE_CHROMIUM,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find(path=>path && existsSync(path));
  browser = await chromium.launch({executablePath, headless:true, timeout:60000});
  const f = await fixture();
  server.listen(webPort,'127.0.0.1');
  await once(server,'listening');
  const context = await browser.newContext({viewport:{width:1280,height:850},locale:'es-UY'});
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error=>pageErrors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.goto(origin + '/app', {waitUntil:'domcontentloaded'});
  await page.getByLabel('Correo').fill(f.email);
  await page.getByLabel('Contraseña').fill(f.password);
  await page.locator('#login [type=submit]').click();
  await page.locator('[data-event-id="'+f.event+'"]').first().click();
  await page.locator('[data-v=venta]').click();
  const item = page.locator('.prod[data-add="'+f.product+'"]');
  await item.click();
  await item.click();
  const salePath = '/events/'+f.event+'/sales/cash';
  const saleResponse = page.waitForResponse(r=>new URL(r.url()).pathname===salePath && r.request().method()==='POST');
  await page.locator('[data-go]').click();
  const confirmed = await saleResponse;
  assert.equal(confirmed.status(),200);
  const sale = await confirmed.json();
  assert.equal(sale.total,'200.2002');
  await page.waitForFunction(() => !document.querySelector('[data-go]')?.textContent.includes('Confirmando'));
  await page.reload({ waitUntil:'domcontentloaded' });
  await page.locator('[data-v=trazabilidad]').click();
  const ledger = '/events/'+f.event+'/ledger?productId='+f.product+'&accountId='+f.account;
  const history = await (await context.request.get(origin+ledger)).json();
  assert.equal(history.inventory.at(-1).operationId,sale.operationId);
  assert.equal(history.cash.at(-1).operationId,sale.operationId);
  await page.locator('[data-v=inventario]').click();

  // Exercise idempotency at the HTTP boundary, using the same browser session.
  const receiptPath = origin+'/events/'+f.event+'/inventory/receipts';
  const key = randomBytes(16).toString('hex');
  const post = quantity => context.request.post(receiptPath,{
    headers:{Origin:origin,'Idempotency-Key':key}, data:{productId:f.product,quantity,reason:'Abastecimiento QA'},
  });
  const [r1,r2] = await Promise.all([post('3.250'),post('3.25')]);
  assert.deepEqual([r1.status(),r2.status()],[200,200]);
  const receipt = await r1.json();
  assert.deepEqual(receipt,await r2.json());
  assert.equal(receipt.quantityBefore,'8.000');
  assert.equal(receipt.quantityAfter,'11.250');
  assert.equal((await post('4')).status(),409);
  const { rows: [final] } = await pool.query(`SELECT
    (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) AS sales,
    (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) AS payments,
    (SELECT count(*)::int FROM more_price.inventory_movements WHERE event_id=$1) AS movements,
    (SELECT balance FROM more_price.financial_states WHERE account_id=$2) AS cash`,[f.event,f.account]);
  assert.deepEqual(final,{sales:1,payments:1,movements:3,cash:'200.2002'});
  await page.locator('[data-v=venta]').click();
  await capture(page,'punto-de-venta');
  await page.setViewportSize({width:390,height:844});
  await item.waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'Desborde horizontal a 390px');
  await capture(page,'punto-de-venta-movil');
  await page.locator('#out').click();
  await page.locator('#login').waitFor();
  assert.equal((await context.request.get(origin+'/events')).status(),401);
  assert.deepEqual(pageErrors,[]);
  assert.deepEqual(serverErrors,[]);
  console.log(JSON.stringify({code, event:f.event, browser:browser.version(), sale:sale.operationId,
    receipt:receipt.operationId, stock:receipt.quantityAfter, cash:final.cash}));
} finally {
  await browser?.close();
  if (server.listening) await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
