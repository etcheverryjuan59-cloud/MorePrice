
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import pg from 'pg';
import * as XLSX from 'xlsx';
import {chromium} from 'playwright-core';
const fixture=JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE,'utf8'));
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const remote=process.env.MORE_PRICE_IMPORT_PREVIEW==='1';
const info=(await pool.query('select current_database() db,inet_server_port() port')).rows[0];
if(remote){
 assert(new URL(process.env.DATABASE_URL).hostname.endsWith('.neon.tech'));
 assert.equal(info.db,process.env.MORE_PRICE_FIXTURE_DATABASE);
}else{assert.equal(info.db,'more_price_test');assert.equal(info.port,55439);}
const product=(await pool.query("SELECT p.id FROM more_price.products p JOIN more_price.event_products ep ON ep.product_id=p.id WHERE ep.event_id=$1 AND p.name='Agua mineral'",[fixture.eventId])).rows[0].id;
const sku='IMP-'+fixture.eventId;
await pool.query('UPDATE more_price.products SET sku=$1 WHERE id=$2',[sku,product]);
const origin=remote?process.env.MORE_PRICE_ORIGIN:'http://127.0.0.1:18991';
const server=remote?null:spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env:{...process.env,PORT:'18991',MORE_PRICE_ORIGIN:origin},stdio:['ignore','pipe','pipe'],windowsHide:true});
let browser;
try{
 if(server)await once(server.stdout,'data');
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,
   args:['--disable-gpu'],timeout:90000});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 context.setDefaultNavigationTimeout(90000);
 if(!remote)context.setDefaultTimeout(60000);
 const authHeaders=request=>({...request.headers(),...(remote?{'x-vercel-trusted-oidc-idp-token':process.env.VERCEL_OIDC_TOKEN}:{})});
 if(remote)await context.route(origin+'/**',route=>route.continue({headers:authHeaders(route.request())}));
 const page=await context.newPage();
 if(!remote){
   page.on('pageerror',error=>console.error('Error de interfaz',error.name,error.stack?.split('\n').find(l=>l.includes('.js:'))?.match(/[\w-]+\.js:\d+:\d+/)?.[0]||''));
   page.on('response',r=>{
     const path=new URL(r.url()).pathname;
     if(path.endsWith('/workspace'))console.log('Inventario de QA',r.status());
     if(r.status()>=400&&r.request().resourceType()==='script')console.error('Error al cargar módulo',r.status());
   });
 }
 await page.goto(origin+'/app');
 await page.locator('[name=email]').fill(fixture.users.admin.email);
 await page.locator('[name=password]').fill(process.env.MORE_PRICE_ADMIN_PASSWORD);
 await page.locator('#login button[type=submit]').click();
 await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
 await page.goto(origin+'/app?evento='+fixture.eventId+'&vista=inventario');
 await page.locator('[data-import]').click();
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Codigo','Cantidad'],[sku,'2,5'],['NUEVO','1']]),'Stock');

 const pdfPage=await browser.newPage();
 await pdfPage.setContent('<style>td{padding-right:40px;white-space:nowrap}</style><table><tr><td>Codigo</td><td>Cantidad</td></tr><tr><td>'+sku+'</td><td>2.5</td></tr></table>');
 const pdf=await pdfPage.pdf();await pdfPage.close();
 for(const [filename,bytes] of [['stock.xls',XLSX.write(book,{type:'buffer',bookType:'biff8'})],['stock.pdf',pdf]]){
  const extracted=await page.evaluate(async ({path,filename,data})=>{
   const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename,data})});
   return {status:response.status,body:await response.json()};
  },{path:'/events/'+fixture.eventId+'/inventory/imports/extract',filename,data:bytes.toString('base64')});
  assert.equal(extracted.status,200,JSON.stringify(extracted.body));
  assert(extracted.body.tables[0].rows.flat().includes(sku),filename+': '+JSON.stringify(extracted.body.tables[0].rows));
 }
 const extraction=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/imports/extract'));
 await page.locator('#import-file').setInputFiles({name:'stock.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})});
 const extracted=await extraction;assert.equal(extracted.status(),200,await extracted.text());
 await page.locator('#import-map [name=sku]').selectOption('0');
 await page.locator('#import-map [name=quantity]').selectOption('1');
 await page.locator('#import-map button').click();
 await page.locator('#import-confirm:enabled').waitFor();
 // A preview belongs to exactly one document, sheet and column mapping.
 await page.locator('#import-map [name=quantity]').selectOption('');
 assert.equal(await page.locator('#import-confirm').count(),0);
 await page.locator('#import-map [name=quantity]').selectOption('1');
 await page.locator('#import-map button').click();
 await page.locator('#import-confirm:enabled').waitFor();
 await page.locator('#import-file').setInputFiles({name:'grande.xlsx',mimeType:'application/octet-stream',buffer:Buffer.alloc(2*1024*1024+1)});
 await page.getByText('Máximo 2 MB').waitFor();
 assert.equal(await page.locator('#import-confirm,#import-map').count(),0);
 await page.locator('#import-file').setInputFiles({name:'stock.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})});
 await page.locator('#import-map [name=sku]').selectOption('0');
 await page.locator('#import-map [name=quantity]').selectOption('1');
 await page.locator('#import-map button').click();
 await page.locator('#import-confirm:enabled').waitFor();
 const initial=await pool.query('SELECT quantity FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2',[fixture.eventId,product]);
 assert.equal(initial.rows[0].quantity,'10.000');
 let receipt;
 await page.route('**/inventory/receipts',async route=>{
  if(receipt)return route.fallback();
  const response=await route.fetch({headers:authHeaders(route.request()),maxRedirects:0});assert.equal(response.status(),200);
  receipt=await response.json();await route.abort();
 });
 await page.locator('#import-confirm').click();
 await page.getByText(/Los ingresos confirmados se conservan/).waitFor();
 await page.reload();
 await page.locator('[data-import]').click();
 await page.locator('#import-resume').click();
 await page.getByRole('heading',{name:'Importación terminada'}).waitFor();
 const state=(await pool.query("SELECT quantity,(SELECT count(*)::int FROM more_price.inventory_movements WHERE event_id=$1 AND type='STOCK_RECEIPT') count FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2",[fixture.eventId,product])).rows[0];
 assert.deepEqual(state,{quantity:'12.500',count:1});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 
 await pool.query("UPDATE more_price.event_users SET role='VIEWER' WHERE event_id=$1 AND user_id=$2",[fixture.eventId,fixture.users.admin.id]);
 const forbidden=await page.evaluate(async path=>(await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,'/events/'+fixture.eventId+'/inventory/imports/preview');
 assert.equal(forbidden,403);
 const publicContext=await browser.newContext();
 if(remote)await publicContext.route(origin+'/**',route=>route.continue({headers:authHeaders(route.request())}));
 const publicPage=await publicContext.newPage();
 await publicPage.goto(origin+'/app');
 const unauthenticated=await publicPage.evaluate(async path=>(await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,'/events/'+fixture.eventId+'/inventory/imports/extract');
 assert.equal(unauthenticated,401);
 console.log(JSON.stringify({event:fixture.eventId,stock:state.quantity,movements:state.count,recovered:true,mobile:390}));
}finally{await browser?.close();server?.kill();await pool.end();}
