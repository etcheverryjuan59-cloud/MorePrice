import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX from 'xlsx';
const remote=!!process.env.TUKI_BEVERAGE_PREVIEW;
const apply=!remote||process.argv.includes('--confirm-preview');
const origin=remote?process.env.TUKI_BEVERAGE_PREVIEW:'http://127.0.0.1:19018';
const url=new URL('/app?prueba=1&bebidas=1&vista=caja',origin);
const dir=join(tmpdir(),remote?'tuki-shifts-preview':'tuki-shifts-local');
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
   const env={...process.env,PORT:'19018',MORE_PRICE_ORIGIN:origin,TUKI_SHIFT_EVENT:fixture.eventId,TUKI_PREVIEW_TRIAL_EVENT:fixture.eventId,VERCEL_ENV:'preview'};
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
 await page.locator('.cash-desk').waitFor();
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
 const stock='TB-CCO-600';
 const initial=await state();
 const same=async w=>assert.deepEqual(await state(),w);
 const heading=async title=>page.locator('#inbound h2').filter({hasText:title}).waitFor();
 const close=async()=>page.tap('#close-detail');
 const fit=async file=>{
   assert(await page.evaluate(()=>[document.querySelector('#detail'),document.querySelector('#inbound')].every(d=>d.scrollWidth<=d.clientWidth+1)),file);
   await capture(file);
 };
 const supplier=initial.drinks.suppliers.find(v=>v.id==='coca').supplierId;
 const account='.payables [data-ledger="'+supplier+'"]';
 const credits=w=>w.operations.filter(o=>o.purchase?.supplierId===supplier&&o.purchase.payment==='CREDIT');
 const payments=w=>w.operations.filter(o=>o.supplierPayment?.supplierId===supplier);
 const owed=w=>credits(w).reduce((x,o)=>x+Math.round(o.purchase.total*100),0)-payments(w).reduce((x,o)=>x+Math.round(o.supplierPayment.amount*100),0);
 const due=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 assert(initial.drinks.shifts);
 const sprite='TB-SPR-600';
 const product=sku=>initial.products.find(p=>p.sku===sku).id;
 const turns=(w,type)=>w.operations.filter(o=>o.type==='CASH_'+type);
 const cashStart=balance(initial);
 const getPdf=async (selector,file)=>{
   const pdf=await download(selector);
   const data=new Uint8Array(await readFile(pdf));
   const task=getDocument({data,disableFontFace:true,verbosity:0});
   try{
     const doc=await task.promise;
     const first=await doc.getPage(1);
     const text=(await first.getTextContent()).items.map(it=>it.str).join(' ');
     assert.match(text,/CIERRE DE CAJA/i);assert.match(text,/Fondo de apertura/i);
   }finally{await task.destroy();}
   const {copyFile}=await import('node:fs/promises');
   await copyFile(pdf,join(dir,file+'.pdf'));
 };
 console.log('Estado inicial', {cashStart,stock:quantity(initial,stock),sprite:quantity(initial,sprite),debt:owed(initial)/100,opened:turns(initial,'OPEN').length,closed:turns(initial,'CLOSE').length});
 const action=async (name,amount,reason,success,interrupt=false)=>{
   await page.tap('[data-shift="'+name+'"]');
   if(name==='CLOSE'){
     await page.fill('#shift-amount',String(amount-1));
     assert(await page.isDisabled('#review-shift'));
     assert.match(await page.innerText('#shift-impact'),/Faltante/);
     await page.fill('#shift-amount',String(amount+1));
     assert.match(await page.innerText('#shift-impact'),/Sobrante/);
     if(Number.isInteger(amount)){
       await page.selectOption('#shift-mode','notes');
       let remaining=amount;
       for(const face of [2000,1000,500,200,100,50,20,10,5,2,1]){
         const n=Math.floor(remaining/face);
         if(n)await page.fill('[data-face="'+face+'"]',String(n));
         remaining%=face;
       }
     }else await page.fill('#shift-amount',String(amount));
     assert.match(await page.innerText('#shift-impact'),/Sin diferencia/);
   }else{
     if(name==='OUT'){
       await page.fill('#shift-amount',String(cashStart+100));
       assert(await page.isDisabled('#review-shift'));
     }
     await page.fill('#shift-amount',String(amount));
     if(name!=='OPEN')assert(await page.isDisabled('#review-shift'));
   }
   if(reason)await page.fill('#shift-reason',reason);
   await fit(name);
   await page.tap('#review-shift');
   if(interrupt)await page.route('**/cash-shifts',async route=>{await route.fetch();await route.abort()},{times:1});
   await page.tap('#confirm-shift');
   if(interrupt){
     await heading('Recuperar operación');
     await page.reload();
     await page.tap('[data-shift="RETRY"]');
     await page.tap('#confirm-shift');
   }
   await heading(success);
   if(name==='CLOSE'){
     assert.match(await page.innerText('#inbound'),/Sin diferencia/);
     await fit('cerrado');
     await getPdf('#inbound [data-shift-pdf]','cierre');
   }
   await close();
   console.log(success);
 };
 const receive=async (sku,method)=>{
   await page.tap('.purchases [data-buy]');
   await page.selectOption('#buy-vendor',supplier);
   await page.fill('#buy-search',sku);
   await page.tap('[data-pick="'+product(sku)+'"]');
   await page.fill('[data-field=quantity]','1');
   await page.fill('[data-field=unitCost]','63');
   await page.selectOption('#buy-payment',method);
   if(method==='CREDIT')await page.fill('#buy-due',due);
   await page.tap('#buy-review');
   await heading('Revisá la compra');
   await page.tap('#apply-supply');
   await heading('Compra registrada');
   await page.locator('#inbound [data-op]').waitFor();
   await close();
   console.log('Compra',method);
 };
 await capture('inicio');
 if(apply){
   product(sprite);
   assert(cashStart>=16);
   assert.equal(turns(initial,'OPEN').length,turns(initial,'CLOSE').length);
   await action('OPEN',cashStart,'','Turno abierto',!remote);
   const opened=await state();
   assert.equal(balance(opened),cashStart);
   assert.equal(turns(opened,'OPEN').length,turns(initial,'OPEN').length+1);
   await action('IN',50,'Cambio para la barra','Ingreso registrado');
   assert.equal(balance(await state()),cashStart+50);
   await action('OUT',50,'Devolución del cambio','Retiro registrado');
   assert.equal(balance(await state()),cashStart);
   await module('venta');
   await page.tap('.product [data-add="'+product(stock)+'"]');
   await page.tap('[data-cart]');
   await page.tap('.order-sheet [data-pay]');
   await page.locator('.order-sheet [data-ticket]').waitFor();
   await page.tap('.order-sheet [data-next]');
   const sold=await state();
   assert.equal(quantity(sold,stock),quantity(initial,stock)-1);
   assert.equal(balance(sold),cashStart+110);
   console.log('Venta registrada');
   await module('compras');
   await receive(stock,'CASH');
   const bought=await state();
   assert.equal(quantity(bought,stock),quantity(initial,stock));
   assert.equal(balance(bought),cashStart+47);
   await receive(sprite,'CREDIT');
   const debt=await state();
   const added=credits(debt).filter(op=>!credits(initial).some(o=>o.id===op.id));
   assert.equal(added.length,1);
   assert.equal(owed(debt),owed(initial)+6300);
   assert.equal(quantity(debt,sprite),quantity(initial,sprite)+1);
   assert.equal(balance(debt),cashStart+47);
   await module('cuentas');
   await page.tap(account);
   await page.tap('[data-credit="'+added[0].id+'"]');
   await page.selectOption('#debt-method','CASH');
   await page.tap('#settle-full');
   await page.tap('#debt-review');
   await heading('Revisá el pago');
   await page.tap('#post-payment');
   await heading('Pago registrado');
   await close();
   const paid=await state();
   assert.equal(owed(paid),owed(initial));
   assert.equal(balance(paid),cashStart-16);
   assert.equal(quantity(paid,sprite),quantity(debt,sprite));
   console.log('Pago aplicado');
   await module('caja');
   assert.equal(await page.locator('.cash-desk .shift-entry').count(),5);
   await capture('turno');
   await page.setViewportSize({width:320,height:760});
   await capture('turno-320');
   await action('CLOSE',balance(paid),'','Turno cerrado');
   const final=await state();
   assert.equal(turns(final,'CLOSE').length,turns(initial,'CLOSE').length+1);
   assert.equal(Number(turns(final,'CLOSE')[0].shift.difference),0);
   assert.equal(balance(final),cashStart-16);
   console.log('Cierre verificado',{fondo:cashStart,efectivo:balance(final),deuda:owed(final)/100});
 }
 const beforePdf=await state();
 if(turns(beforePdf,'CLOSE').length){
   await page.locator('[data-shift-details]').first().tap();
   await heading('Cierre de caja');
   await fit('detalle');
   await getPdf('#inbound [data-shift-pdf]','historial');
   await close();
   await same(beforePdf);
 }
 await capture('historial');
 const allCash=beforePdf.operations.flatMap(o=>o.cash.filter(m=>m.type==='CASH'));
 if(allCash.length){
   await page.tap('.cash-history summary');
   const sheet=await download('.cash-history [data-export]');
   const workbook=XLSX.read(await readFile(sheet));
   const rows=XLSX.utils.sheet_to_json(workbook.Sheets.Caja,{header:1});
   assert.equal(rows.length,allCash.length+1);
   await page.tap('.cash-history summary');
 }
 if(turns(beforePdf,'OPEN').length===turns(beforePdf,'CLOSE').length){
   // En una caja cerrada el pedido puede prepararse, pero no cobrarse.
   await module('venta');
   await page.tap('.product [data-add="'+product(stock)+'"]');
   await page.tap('[data-cart]');
   assert(await page.isDisabled('.order-sheet [data-pay]'));
   await page.tap('.order-sheet .cash-warning a');
   await page.locator('[data-shift="OPEN"]').waitFor();
   await same(beforePdf);
   await page.evaluate(()=>document.documentElement.dataset.theme='dark');
   await capture('caja-oscura');
   await page.setViewportSize({width:844,height:390});
   await capture('horizontal');
 }
 assert.deepEqual(errors,[]);
 console.log('OK · turno, movimientos, arqueo y PDF',{remote,apply});
}catch(error){
 if(page){
   await page.screenshot({path:join(dir,'error.png')}).catch(()=>{});
   console.error((await page.locator('#inbound .supply-error').allTextContents().catch(()=>[])).join(' ').slice(0,150));
 }
 console.error(String(error.stack).replace(/_vercel_share=[^&\s"]+/g,'acceso-privado').slice(0,750));
 process.exitCode=1;
}finally{await browser?.close();server?.kill();}
