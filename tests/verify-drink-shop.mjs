import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import * as XLSX from 'xlsx';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import '../public/tuki/drinks.js';

// Solo la ejecución local explícita con --sale puede generar un cobro adicional.
const remote=!!process.env.TUKI_BEVERAGE_PREVIEW;
const sell=process.argv.includes('--sale');
const origin=remote?process.env.TUKI_BEVERAGE_PREVIEW:'http://127.0.0.1:18998';
const url=new URL('/app?prueba=1&bebidas=1',origin);
const dir=join(tmpdir(),remote?'tuki-drinks-preview':'tuki-drinks-local');
await mkdir(dir,{recursive:true});
let browser,server;
try{
 if(remote){
   assert(!sell);
   assert.match(origin,/^https:\/\/more-price-[a-z0-9]+-armhel-ferreteria\.vercel\.app$/);
   const grant=JSON.parse(await readFile(process.env.TUKI_BEVERAGE_ACCESS,'utf8'));
   const token=Object.keys(grant.protectionBypass).find(k=>grant.protectionBypass[k].scope==='shareable-link');
   assert(token);
   url.searchParams.set('_vercel_share',token);
 }else{
   const seed=()=>JSON.parse(execFileSync(process.execPath,['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{encoding:'utf8',windowsHide:true}));
   const fixture=seed();
   assert.deepEqual(seed(),{...fixture,created:false});
   const env={...process.env,PORT:'18998',MORE_PRICE_ORIGIN:origin,TUKI_PREVIEW_TRIAL_EVENT:fixture.eventId,VERCEL_ENV:'preview'};
   delete env.DATABASE_URL_UNPOOLED;
   server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env,stdio:['ignore','pipe','inherit'],windowsHide:true});
   await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor no disponible')})]);
 }
 browser=await chromium.launch({channel:'msedge',args:['--disable-gpu'],timeout:90000});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(65000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const capture=async file=>{
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+' desborde');
   await page.screenshot({path:join(dir,file+'.png'),animations:'disabled'});
 };
 const download=async selector=>{
   const [d]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
   return d.path();
 };
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.locator('[data-preview-trial]').waitFor();
 await capture('acceso');
 await page.tap('.demo-entry');
 await page.locator('#section-dashboard:visible').waitFor();
 const openInventory=async()=>{
   if(await page.locator('#menu').isVisible())await page.tap('#menu');
   await page.tap('[data-section="inventory"]');
   await page.locator('#drink-receive:visible').waitFor();
 };
 await openInventory();
 const catalog=XLSX.read(await readFile(await download('.drink-files a:first-child')));
 assert.deepEqual(catalog.SheetNames,['Productos','Proveedores','Clientes']);
 const book=XLSX.read(await readFile(await download('.drink-files a:last-child')));
 const rows=XLSX.utils.sheet_to_json(book.Sheets.Stock);
 assert.equal(rows.length,10);
 assert.equal(rows.reduce((sum,row)=>sum+row.Cantidad,0),92);
 const demoState=()=>page.evaluate(()=>({
   stock:Object.fromEntries(products.map(p=>[p.sku,p.stock])),cash:total(cashRows())
 }));
 const before=await demoState();
 await page.tap('#drink-receive');
 await page.locator('#drink-apply').waitFor();
 assert.equal(await page.locator('#detail .drink-catalog > div').count(),10);
 await capture('reposicion');
 await page.tap('#detail > .action');
 assert.deepEqual(await demoState(),before);
 await page.tap('#drink-receive');
 await page.tap('#drink-apply');
 assert(await page.isDisabled('#drink-receive'));
 const expected=structuredClone(before);
 for(const {Codigo,Cantidad} of rows)expected.stock[Codigo]+=Cantidad;
 assert.deepEqual(await demoState(),expected);
 await page.reload();
 await page.tap('#loginBtn');
 await page.locator('#section-dashboard:visible').waitFor();
 assert.deepEqual(await demoState(),before);
 console.log('OK · planillas, cancelación, 92 unidades, caja sin cambios y reinicio');
 await page.goto(origin+'/app?prueba=1&bebidas=1');
 await page.locator('[data-preview-trial]').tap();
 await page.locator('.drinks-test').waitFor();
 const event=new URL(page.url()).searchParams.get('evento');
 const route='/events/'+event;
 const getWorkspace=async()=>{
   const resp=await page.request.get(origin+route+'/workspace');
   assert.equal(resp.status(),200);
   return resp.json();
 };
 const initial=await getWorkspace();
 const original=initial.products.find(p=>p.sku==='TB-CCO-600');
 const originalStock=Number(original.quantity),cash=Number(initial.accounts[0].balance);
 const count=globalThis.TukiBebidas.products.length;
 assert.equal(initial.products.filter(p=>globalThis.TukiBebidas.products.some(row=>row.sku===p.sku)).length,count);
 assert.equal(initial.drinks.suppliers.length,8);
 assert.equal(initial.drinks.customers.length,20);
 assert.equal(await page.locator('.products .product').count(),24);
 await page.waitForFunction(()=>[...document.querySelectorAll('.drink-image')].slice(0,4).every(img=>img.naturalWidth>0));
 await capture('pos');
 await page.locator('[data-more-drinks]').click();
 assert.equal(await page.locator('.products .product').count(),48);
 await page.evaluate(()=>scrollTo(0,0));
 await page.selectOption('select[data-facet=category]','Cervezas');
 await page.fill('#search','Pilsen 473');
 assert(await page.locator('.product').count()>=1);
 await page.selectOption('select[data-facet=category]','');
 await page.fill('#search','coca cola sin azucar 600');
 assert.equal(await page.locator('.product').count(),1);
 await page.fill('#search','');
 const view=async name=>{
   await page.goto(origin+'/app?evento='+event+'&vista='+name,{waitUntil:'domcontentloaded'});
   await page.locator('.drinks-test').waitFor();
 };
 await page.tap('.mobile-menu');
 await page.locator('.rail a[href*="vista=proveedores"]').click();
 await page.locator('.drink-person').first().waitFor();
 assert.equal(await page.locator('.drink-person').count(),8);
 await capture('proveedores');
 await page.fill('#drink-search','Coca-Cola');
 const vendor=page.locator('.drink-person').filter({hasText:'Distribuidora del Plata'});
 await vendor.locator('a').click();
 await page.locator('.drink-entry').first().waitFor();
 assert.match(await page.locator('.drink-count').textContent(),/87 presentaciones/);
 await capture('stock');
 const report=XLSX.read(await readFile(await download('[data-export]')));
 assert.equal(XLSX.utils.sheet_to_json(report.Sheets.Inventario).length,87);
 await page.fill('#drink-search',original.sku);
 await page.locator('[data-product]').tap();
 assert.equal(await page.locator('#restock').count(),0);
 await page.locator('#close-detail').tap();
 await view('clientes');
 assert.equal(await page.locator('.drink-person').count(),20);
 await page.fill('#drink-search','Alma Suarez');
 await capture('clientes');
 await page.locator('a[href*="cliente=TB-CLI-001"]').click();
 await page.locator('.drink-image').first().waitFor();
 for(const [width,height] of [[844,390],[320,650],[390,844]]){
   await page.setViewportSize({width,height});
   await page.locator(width>height?'button.product':'article.product').first().waitFor();
   await capture('pos-'+width);
 }
 await page.locator('.product [data-add="'+original.id+'"]').tap();
 await page.tap('[data-cart]');
 assert.equal(await page.inputValue('#drink-client'),'TB-CLI-001');
 await page.selectOption('#drink-client','TB-CLI-003');
 await page.locator('.order-sheet [data-add]').tap();
 assert.equal(await page.inputValue('#drink-client'),'TB-CLI-003');
 assert.match(await page.locator('.order-sheet .sum').textContent(),/220/);
 await capture('pedido');
 if(sell){
   const req=page.waitForRequest(r=>r.url().endsWith('/sales/cash'));
   await page.tap('.order-sheet [data-pay]');
   const sent=await req;
   await page.locator('.order-sheet [data-ticket]').waitFor();
   const duplicate=await page.request.post(origin+route+'/sales/cash',{headers:{origin,'idempotency-key':sent.headers()['idempotency-key']},data:{...sent.postDataJSON(),testCustomer:'TB-CLI-002'}});
   assert.equal(duplicate.status(),409);
   await page.tap('.order-sheet [data-next]');
   await page.tap('[data-cart]');
   assert.equal(await page.inputValue('#drink-client'),'');
 }
 await page.tap('.order-sheet [data-dismiss]');
 await view('ventas');
 const state=await getWorkspace();
 assert.equal(Number(state.products.find(p=>p.id===original.id).quantity),originalStock-(sell?2:0));
 assert.equal(Number(state.accounts[0].balance),cash+(sell?220:0));
 assert.equal(state.operations.length,initial.operations.length+(sell?1:0));
 const sale=state.operations.find(o=>o.testCustomer && o.saleId);
 if(sell)assert.equal(sale.testCustomer,'TB-CLI-003');
 const buyer=state.drinks.customers.find(c=>c.id===sale.testCustomer);
 await page.locator('[data-op="'+sale.id+'"]').tap();
 assert((await page.locator('#detail').innerText()).includes(buyer.name));
 const ticket=await download('#detail [data-ticket]');
 const bytes=await readFile(ticket);
 const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});
 const pdf=await task.promise;
 let content='';
 for(let i=1;i<=pdf.numPages;i++)content+=(await (await pdf.getPage(i)).getTextContent()).items.map(item=>item.str).join(' ');
 assert(content.includes(buyer.name)&&content.includes(sale.operator)&&content.includes('TOTAL'));
 await task.destroy();
 await page.locator('#close-detail').click();
 if(remote){
   const {writeFile}=await import('node:fs/promises');
   await writeFile('../Tuki/Ticket-Barra-Preview.pdf',bytes);
 }
 assert.deepEqual(await getWorkspace(),state);
 assert.deepEqual(errors,[]);
 console.log({remote,count,stock:originalStock,cash,sell,pdf:true,dir});
}catch(error){
 console.error(String(error.stack).replace(/_vercel_share=[^&\s"]+/g,'acceso-privado').slice(0,850));
 process.exitCode=1;
}finally{await browser?.close();server?.kill();}
