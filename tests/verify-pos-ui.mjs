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
async function balances(){
 const result=await pool.query(`SELECT i.product_id, i.quantity, f.balance
   FROM more_price.inventory_states i
   JOIN more_price.financial_states f ON f.event_id=i.event_id
   WHERE i.event_id=$1 ORDER BY i.product_id`,[fixture.eventId]);
 assert.equal(result.rowCount,products.length);
 return result.rows.map(r=>({id:r.product_id,stock:Number(r.quantity),cash:Number(r.balance)}));
}
const before=await balances();
async function contrast(locator,background){
 return locator.evaluate((el,selector)=>{
   const luminance=css=>{
     const [r,g,b]=css.match(/\d+/g).map(n=>Number(n)/255)
       .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
     return 0.2126*r+0.7152*g+0.0722*b;
   };
   const fg=luminance(getComputedStyle(el).color);
   const bg=luminance(getComputedStyle(el.closest(selector)).backgroundColor);
   return (Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
 },background);
}
for(const [i,p] of selected.entries()){
 await pool.query('UPDATE more_price.products SET tax_rate=$2 WHERE id=$1',[p.id,[22,10,0][i]]);
 await pool.query('UPDATE more_price.event_products SET sale_price=$3 WHERE event_id=$1 AND product_id=$2',[fixture.eventId,p.id,[122,110,50][i]]);
}
const origin=remote?process.env.MORE_PRICE_ORIGIN:'http://127.0.0.1:18992';
const server=remote?null:spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env:{...env,PORT:'18992',MORE_PRICE_ORIGIN:origin},stdio:['ignore','pipe','pipe'],windowsHide:true});
let browser;
try{
 if(server)await once(server.stdout,'data');
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-gpu']});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultNavigationTimeout(90000);
 if(remote)await page.route(origin+'/**',route=>route.continue({headers:{...route.request().headers(),'x-vercel-trusted-oidc-idp-token':process.env.VERCEL_OIDC_TOKEN}}));
 await page.goto(origin+'/app');
 await page.locator('[name=email]').fill(fixture.users.admin.email);
 await page.locator('[name=password]').fill(password);
 await page.locator('#login button[type=submit]').click();
 await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
 await page.goto(origin+'/app?evento='+fixture.eventId+'&vista=venta');
 const menu=page.getByRole('button',{name:'Abrir navegación'});
 const inventory=page.locator('.rail [data-nav][href*="vista=inventario"]');
 for(const width of [320,430,390]){
   await page.setViewportSize({width,height:width===320?560:844});
   await menu.waitFor();
   const box=await menu.boundingBox();
   assert(box.width>=44&&box.height>=44,'botón de navegación táctil');
   assert(await contrast(menu,'.topbar')>=3,'contraste del menú');
   await menu.tap();
   await inventory.waitFor();
   assert(await contrast(inventory,'.rail')>=4.5,'contraste de los enlaces');
   await menu.tap();
   await inventory.waitFor({state:'hidden'});
 }
 const catalog=page.locator('.products');
 const sheet=page.locator('.order-sheet[open]');
 const bar=page.locator('.mobile-total');
 const scroll=()=>page.evaluate(()=>window.scrollY);
 const add=p=>catalog.locator('[data-add="'+p.id+'"]').tap();
 const total=async (container,amount)=>assert.match(await container.locator('.sum').textContent(),new RegExp('UYU '+amount+'$'));
 const [first,second,third]=selected;
 for(const p of selected)await add(p);
 assert.match(await bar.textContent(),/3 artículos.*UYU 282/);
 await bar.locator('[data-cart]').tap();
 const breakdown=sheet.getByLabel('Desglose de IVA');
 assert(await contrast(breakdown.locator('small'),'.order-sheet')>=4.5,'contraste del aviso de IVA');
 assert.match(await breakdown.textContent(),/Neto estimado\s*UYU 250/);
 for(const rate of [0,10,22])assert.match(await breakdown.textContent(),new RegExp('IVA '+rate+'%.*?UYU '+rate));
 await total(sheet,282);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde horizontal móvil');
 await page.screenshot({path:join(tmpdir(),'more-price-pos-iva-mobile.png')});
 await sheet.locator('[data-dismiss]').tap();

 // Exercise the sticky bar and editable sheet away from the top of the catalog.
 await page.setViewportSize({width:360,height:560});
 await page.evaluate(()=>window.scrollTo(0,120));
 const y=await scroll();
 assert(y>0);
 const bounds=await bar.boundingBox();
 assert(bounds.y>=0&&bounds.y+bounds.height<=560,'total fijo visible al hacer scroll');
 await bar.locator('[data-cart]').tap();
 await sheet.locator('[data-add="'+first.id+'"]').tap();
 await total(sheet,404);
 await sheet.locator('[data-minus="'+first.id+'"]').tap();
 await total(sheet,282);
 await sheet.locator('[data-remove="'+third.id+'"]').tap();
 assert.equal(await sheet.locator('[data-remove]').count(),2);
 await total(sheet,232);
 await sheet.locator('[data-dismiss]').tap();
 assert.equal(await scroll(),y);
 assert.match(await bar.textContent(),/2 artículos.*UYU 232/);
 assert(await catalog.locator('[data-minus="'+third.id+'"]').isDisabled());
 await add(third);
 await catalog.locator('[data-minus="'+second.id+'"]').tap();
 assert.match(await bar.textContent(),/2 artículos.*UYU 172/);
 await add(second);
 await bar.locator('[data-cart]').tap();
 await page.setViewportSize({width:844,height:390});
 await sheet.waitFor({state:'hidden'});
 await catalog.locator('button.product[data-add]').first().waitFor();
 await total(page,282);

 // The desktop sale view must also recover the same draft after a reload.
 await page.setViewportSize({width:1672,height:941});
 await page.reload();
 await page.getByLabel('Desglose de IVA').waitFor();
 await total(page,282);
 await page.screenshot({path:join(tmpdir(),'more-price-pos-iva-desktop.png'),fullPage:true});
 // Change the authoritative price after the order is displayed.
 const changed=await page.evaluate(async ({event,product,key})=>{
  const r=await fetch('/events/'+event+'/prices/'+product,{method:'PUT',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({salePrice:'244',currency:'UYU'})});return r.status;
 },{event:fixture.eventId,product:selected[0].id,key:randomUUID()});
 assert.equal(changed,200);
 const created=await page.evaluate(async key=>{
  const r=await fetch('/catalog/products',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({sku:key,name:'Producto ficticio QA',taxRate:10})});return {status:r.status,body:await r.json()};
 },randomUUID());
 assert.equal(created.status,200,JSON.stringify(created.body));
 const rejected=page.waitForResponse(r=>r.url().endsWith('/sales/cash')&&r.request().method()==='POST');
 await page.locator('[data-pay]').click();
 assert.equal((await rejected).status(),409);
 await page.getByText('El efectivo no coincide con el total vigente',{exact:true}).waitFor();
 await total(page,404);
 assert.deepEqual(await balances(),before);
 assert.equal((await pool.query('SELECT count(*) n FROM more_price.sales WHERE event_id=$1',[fixture.eventId])).rows[0].n,'0');
 await page.setViewportSize({width:390,height:844});
 await catalog.locator('.product [data-add]').first().waitFor();
 await bar.locator('[data-cart]').tap();
 await total(sheet,404);
 await sheet.locator('[data-pay]').tap();
 await page.getByRole('heading',{name:'Venta confirmada'}).waitFor();
 const sales=(await pool.query('SELECT total FROM more_price.sales WHERE event_id=$1',[fixture.eventId])).rows;
 assert.equal(sales.length,1);assert.equal(sales[0].total,'404.0000');
 const after=before.map(({id,stock,cash})=>({id,stock:stock-(selected.some(p=>p.id===id)?1:0),cash:cash+404}));
 assert.deepEqual(await balances(),after);
 await sheet.locator('[data-next]').tap();
 await sheet.waitFor({state:'hidden'});
 assert.match(await bar.textContent(),/0 artículos.*UYU 0/);
 console.log(JSON.stringify({eventId:fixture.eventId,ivaMixto:true,precioActualizado:true,unaVenta:'404.0000',stockYCaja:true,pedidoMovil:true,menu:true,vistas:[320,360,390,430,844,1672]}));
}finally{await browser?.close();server?.kill();await pool.end();}
