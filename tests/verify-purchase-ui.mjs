import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import * as XLSX from 'xlsx';
const remote=!!process.env.TUKI_BEVERAGE_PREVIEW;
const apply=!remote||process.argv.includes('--confirm-preview');
const origin=remote?process.env.TUKI_BEVERAGE_PREVIEW:'http://127.0.0.1:18995';
const url=new URL('/app?prueba=1&bebidas=1&vista=compras',origin);
const dir=join(tmpdir(),remote?'tuki-supply-preview':'tuki-supply-local');
await mkdir(dir,{recursive:true});
let browser,server,page;
try{
 if(remote){
   if(apply)assert(process.env.TUKI_TEST_EVENT);
   assert.match(origin,/^https:\/\/more-price-[a-z0-9]+-armhel-ferreteria\.vercel\.app$/);
   const grant=JSON.parse(await readFile(process.env.TUKI_BEVERAGE_ACCESS,'utf8'));
   const token=Object.keys(grant.protectionBypass).find(k=>grant.protectionBypass[k].scope==='shareable-link');
   assert(token);
   url.searchParams.set('_vercel_share',token);
 }else{
   const seed=()=>JSON.parse(execFileSync(process.execPath,['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{encoding:'utf8',windowsHide:true}));
   const fixture=seed();
   assert.deepEqual(seed(),{...fixture,created:false});
   const env={...process.env,PORT:'18995',MORE_PRICE_ORIGIN:origin,TUKI_PREVIEW_TRIAL_EVENT:fixture.eventId,VERCEL_ENV:'preview'};
   delete env.DATABASE_URL_UNPOOLED;
   server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env,stdio:['ignore','pipe','inherit'],windowsHide:true});
   await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor no disponible')})]);
 }
 browser=await chromium.launch({channel:'msedge',args:['--disable-gpu'],timeout:90000});
 page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(remote?35000:15000);
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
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
 await page.tap('[data-preview-trial]');
 await page.locator('.drinks-test').waitFor();
 await page.locator('.purchases [data-buy]').waitFor();
 const event=new URL(page.url()).searchParams.get('evento');
 if(remote&&apply)assert.equal(event,process.env.TUKI_TEST_EVENT);
 const state=async()=>{
   const resp=await page.request.get(origin+'/events/'+event+'/workspace');
   assert.equal(resp.status(),200);
   const w=await resp.json();
   assert(w.drinks.trial&&w.event.status==='ACTIVE');
   return w;
 };
 const module=async name=>{
   await page.tap('.mobile-menu');
   await page.locator('.rail a[href*="vista='+name+'&"]').click();
   await page.locator('.drinks-test').waitFor();
 };
 const quantity=(w,sku)=>Number(w.products.find(p=>p.sku===sku)?.quantity||0);
 const balance=w=>Number(w.accounts[0].balance);
 const stock='TB-CCO-600',other='TB-FAN-600',added='TB-LIMA-355';
 const initial=await state();
 const same=async w=>assert.deepEqual(await state(),w);
 const heading=async title=>page.locator('#inbound h2').filter({hasText:title}).waitFor();
 const close=async()=>page.tap('#close-detail');
 const fit=async file=>{
   assert(await page.evaluate(()=>[document.querySelector('#detail'),document.querySelector('#inbound')].every(d=>d.scrollWidth<=d.clientWidth+1)),file);
   await capture(file);
 };
 await module('proveedores');
 const supplier=initial.drinks.suppliers.find(v=>v.id==='coca').supplierId;
 const startPurchase=async(sku,payment,qty)=>{
   await page.tap('[data-buy="'+supplier+'"]');
   await page.fill('#buy-search',sku);
   await page.tap('[data-pick="'+initial.products.find(p=>p.sku===sku).id+'"]');
   await page.fill('[data-field=quantity]',qty);
   await page.fill('[data-field=unitCost]','63');
   await page.selectOption('#buy-payment',payment);
   await page.tap('#buy-review');
   await heading('Revisá la compra');
 };
 await startPurchase(stock,'CASH','2');
 assert.match(await page.innerText('#inbound'),/126,00/);
 await fit('compra');
 await close();
 await same(initial);
 let current=initial;
 if(apply){
   await startPurchase(stock,'CASH','2');
   if(!remote){
     await page.route('**/purchases',async route=>{await route.fetch();await route.abort()},{times:1});
   }
   await page.tap('#apply-supply');
   if(!remote){
     await heading('Recuperar operación');
     await page.reload();
     await page.tap('[data-buy="'+supplier+'"]');
     await heading('Recuperar operación');
     await page.tap('#apply-supply');
   }
   await heading('Compra registrada');
   await page.locator('#inbound [data-op]').waitFor();
   await page.tap('#inbound [data-op]');
   assert.match(await page.innerText('#detail'),/Costo unitario/);
   await close();
   current=await state();
   assert.equal(quantity(current,stock),quantity(initial,stock)+2);
   assert.equal(balance(current),balance(initial)-126);
   assert.equal(current.operations.length,initial.operations.length+1);
   console.log('Efectivo OK',balance(initial),'→',balance(current),'Coca-Cola',quantity(initial,stock),'→',quantity(current,stock));
   await startPurchase(other,'TRANSFER','1');
   await page.tap('#apply-supply');
   await heading('Compra registrada');
   await page.locator('#inbound [data-op]').waitFor();
   await close();
   current=await state();
   assert.equal(balance(current),balance(initial)-126);
   assert.equal(quantity(current,other),quantity(initial,other)+1);
   assert.equal(current.operations.length,initial.operations.length+2);
   assert.equal(current.operations[0].cash.length,0);
   console.log('Transferencia OK',quantity(initial,other),'→',quantity(current,other),'saldo',balance(current));
 }
 await module('compras');
 await capture('compras');
 if(current.operations.some(o=>o.purchase)){
   const report=XLSX.read(await readFile(await download('[data-export]')));
   assert.equal(XLSX.utils.sheet_to_json(report.Sheets.Compras).length,current.operations.filter(o=>o.purchase).length);
   assert(report.Sheets.Productos);
 }
 await module('inventario');
 await page.setViewportSize({width:320,height:680});
 await page.tap('[data-load-products]');
 await fit('cargar');
 await page.tap('#sample-file');
 await page.tap('#load-review');
 await heading('Revisá la importación');
 assert.match(await page.innerText('#inbound'),/92 ud/);
 await fit('ejemplo');
 await close();
 await same(current);
 await page.setViewportSize({width:390,height:844});
 const file=()=>{
   const book=XLSX.utils.book_new();
   XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Código','Producto','Cantidad','Precio de venta'],
      [stock,'Coca-Cola Original 600 ml',3,1],[added,'Limonada de la casa 355 ml',5,125.5]]),'Stock');
   return {name:'Recepcion.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})};
 };
 const upload=async()=>{
   await page.tap('[data-load-products]');
   await page.setInputFiles('#load-file',file());
   await page.tap('#load-review');
   await heading('Revisá la importación');
 };
 await upload();
 await fit('importar');
 if(apply){
   if(await page.isVisible('#repeat-inbound'))await page.check('#repeat-inbound');
   await page.tap('#apply-supply');
   await heading('Importación confirmada');
   await page.locator('#inbound [data-op]').waitFor();
   await close();
   const final=await state();
   assert.equal(balance(final),balance(current));
   assert.equal(quantity(final,added),quantity(current,added)+5);
   assert.equal(quantity(final,stock),quantity(current,stock)+3);
   assert.equal(Number(final.products.find(p=>p.sku===stock).price),110);
   assert.equal(Number(final.products.find(p=>p.sku===added).price),125.5);
   assert.equal(final.operations.length,current.operations.length+1);
   current=final;
   console.log('Importación OK',added,quantity(final,added),'Coca-Cola',quantity(final,stock),'saldo',balance(final));
   await upload();
   assert(await page.isDisabled('#apply-supply'));
 }
 await close();
 await same(current);
 if(quantity(current,added)){
   await page.fill('#drink-search',added);
   await page.locator('.drink-entry').first().waitFor();
   assert.match(await page.innerText('.drink-entry'),/Limonada/);
   await capture('alta');
   await module('venta');
   await page.fill('#search',added);
   assert.equal(await page.locator('.product').count(),1);
 }
 await module('caja');
 await capture('caja');
 await same(current);
 assert.deepEqual(errors,[]);
 console.log('OK · compras, Excel, cancelación, importación y caja', {remote,apply,products:current.products.length});
}catch(error){
 if(page){
   await page.screenshot({path:join(dir,'error.png')}).catch(()=>{});
   console.error((await page.locator('#inbound .supply-error').allTextContents().catch(()=>[])).join(' ').slice(0,150));
 }
 console.error(String(error.stack).replace(/_vercel_share=[^&\s"]+/g,'acceso-privado').slice(0,750));
 process.exitCode=1;
}finally{await browser?.close();server?.kill();}
