import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import pg from 'pg';
import {chromium} from 'playwright-core';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const info=(await pool.query('select current_database() db,inet_server_port() port')).rows[0];
const remote=process.env.MORE_PRICE_POS_PREVIEW==='1';
if(remote){assert(new URL(process.env.DATABASE_URL).hostname.endsWith('.neon.tech'));assert.equal(info.db,process.env.MORE_PRICE_FIXTURE_DATABASE);}else{assert.equal(info.db,'more_price_test');assert.equal(info.port,55439);}
const password=randomBytes(24).toString('base64url');
const env={...process.env,MORE_PRICE_TEST_FIXTURES:'1',MORE_PRICE_ADMIN_PASSWORD:password,MORE_PRICE_OP_PASSWORD:password,MORE_PRICE_LECTOR_PASSWORD:password};
const fixture=JSON.parse(execFileSync(process.execPath,['--experimental-transform-types','backend/seed-acceptance.mjs'],{env,encoding:'utf8',windowsHide:true}));
const products=(await pool.query('SELECT ep.product_id id,p.name FROM more_price.event_products ep JOIN more_price.products p ON p.id=ep.product_id WHERE event_id=$1 ORDER BY p.name',[fixture.eventId])).rows;
const selected=products.slice(0,3);
for(const [i,p] of selected.entries()){
 await pool.query('UPDATE more_price.products SET tax_rate=$2 WHERE id=$1',[p.id,[22,10,0][i]]);
 await pool.query('UPDATE more_price.event_products SET sale_price=$3 WHERE event_id=$1 AND product_id=$2',[fixture.eventId,p.id,[122,110,50][i]]);
}
const origin=remote?process.env.MORE_PRICE_ORIGIN:'http://127.0.0.1:18992';
const server=remote?null:spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env:{...env,PORT:'18992',MORE_PRICE_ORIGIN:origin},stdio:['ignore','pipe','pipe'],windowsHide:true});
let browser;
try{
 if(server)await once(server.stdout,'data');
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 if(remote)await page.route(origin+'/**',route=>route.continue({headers:{...route.request().headers(),'x-vercel-trusted-oidc-idp-token':process.env.VERCEL_OIDC_TOKEN}}));
 await page.goto(origin+'/app');
 await page.locator('[name=email]').fill(fixture.users.admin.email);
 await page.locator('[name=password]').fill(password);
 await page.locator('#login button[type=submit]').click();
 await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
 await page.goto(origin+'/app?evento='+fixture.eventId+'&vista=venta');
 for(const p of selected)await page.locator('.product[data-add="'+p.id+'"]').click();
 const breakdown=page.getByLabel('Desglose de IVA');
 assert.match(await breakdown.innerText(),/250/);assert.match(await breakdown.innerText(),/IVA 22%/);
 assert.match(await page.locator('.sum').innerText(),/282/);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde horizontal móvil');
 await page.screenshot({path:join(tmpdir(),'more-price-pos-iva-mobile.png'),fullPage:true});
 await page.setViewportSize({width:1672,height:941});
 await page.goto(origin+'/app?evento='+fixture.eventId);
 await page.getByLabel('Desglose de IVA').waitFor();
 await page.screenshot({path:join(tmpdir(),'more-price-pos-iva-desktop.png'),fullPage:true});
 await page.goto(origin+'/app?evento='+fixture.eventId+'&vista=venta');
 await page.locator('[data-pay]').waitFor();
 // Change the authoritative price after the order is displayed, through Claude's API.
 const changed=await page.evaluate(async ({event,product,key})=>{
  const r=await fetch('/events/'+event+'/prices/'+product,{method:'PUT',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({salePrice:'244',currency:'UYU'})});return r.status;
 },{event:fixture.eventId,product:selected[0].id,key:randomUUID()});
 assert.equal(changed,200);
 const created=await page.evaluate(async key=>{
  const r=await fetch('/catalog/products',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({sku:key,name:'Producto ficticio QA',taxRate:10})});return {status:r.status,body:await r.json()};
 },randomUUID());
 assert.equal(created.status,200,JSON.stringify(created.body));
 await page.locator('[data-pay]').click();
 await page.getByText('El efectivo no coincide con el total vigente',{exact:true}).waitFor();
 assert.match(await page.locator('.sum').innerText(),/404/);
 assert.equal((await pool.query('SELECT count(*) n FROM more_price.sales WHERE event_id=$1',[fixture.eventId])).rows[0].n,'0');
 await page.locator('[data-pay]').click();
 await page.getByRole('heading',{name:'Venta confirmada'}).waitFor();
 const sales=(await pool.query('SELECT total FROM more_price.sales WHERE event_id=$1',[fixture.eventId])).rows;
 assert.equal(sales.length,1);assert.equal(sales[0].total,'404.0000');
 console.log(JSON.stringify({eventId:fixture.eventId,ivaMixto:true,precioActualizado:true,unaVenta:'404.0000',viewport:390}));
}finally{await browser?.close();server?.kill();await pool.end();}
