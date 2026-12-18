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
const origin=remote?process.env.TUKI_BEVERAGE_PREVIEW:'http://127.0.0.1:19016';
const url=new URL('/app?prueba=1&bebidas=1&vista=cuentas',origin);
const dir=join(tmpdir(),remote?'tuki-credit-preview':'tuki-credit-local');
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
   const env={...process.env,PORT:'19016',MORE_PRICE_ORIGIN:origin,TUKI_PREVIEW_TRIAL_EVENT:fixture.eventId,VERCEL_ENV:'preview'};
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
 await page.locator('.payables [data-buy]').waitFor();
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
 const findOrder=(w,id)=>credits(w).find(o=>o.id===id);
 const due=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const start=async()=>{
   await page.tap('.payables [data-buy]');
   await page.selectOption('#buy-vendor',supplier);
   await page.fill('#buy-search',stock);
   await page.tap('[data-pick="'+initial.products.find(p=>p.sku===stock).id+'"]');
   await page.fill('[data-field=quantity]','4');
   await page.fill('[data-field=unitCost]','63');
   await page.selectOption('#buy-payment','CREDIT');
   await page.fill('#buy-due',due);
   assert(!await page.isVisible('#buy-account'));
   await page.tap('#buy-review');
   await heading('Revisá la compra');
 };
 await start();
 assert.match(await page.innerText('#inbound'),/252,00/);
 await fit('recepcion');
 await close();
 await same(initial);
 let current=initial;
 if(apply){
   if(remote)assert.equal(credits(initial).length,0,'Se requiere una prueba sin deudas de ejemplo previas');
   await start();
   await page.tap('#apply-supply');
   await heading('Compra registrada');
   await page.locator('#inbound [data-op]').waitFor();
   await close();
   current=await state();
   assert.equal(owed(current),owed(initial)+25200);
   assert.equal(quantity(current,stock),quantity(initial,stock)+4);
   assert.equal(balance(current),balance(initial));
   assert.equal(current.operations.length,initial.operations.length+1);
   assert.equal(credits(current)[0].cash.length,0);
   assert.equal(credits(current)[0].purchase.dueDate,due);
   console.log('Recepción OK',quantity(initial,stock),'→',quantity(current,stock),'caja',balance(current),'deuda',owed(current)/100);
 }
 await page.tap(account);
 await page.locator('.supplier-name').waitFor();
 const id=credits(current)[0]?.id;
 const button='[data-credit="'+id+'"]';
 const sendPayment=async(kind,amount,interrupt)=>{
   await page.tap(button);
   await page.selectOption('#debt-method',kind);
   await page.fill('#debt-amount','999999');
   assert(await page.isDisabled('#debt-review'));
   await page.fill('#debt-amount',amount);
   await page.tap('#debt-review');
   await heading('Revisá el pago');
   await fit(kind);
   if(interrupt){
     await page.route('**/supplier-payments',async route=>{await route.fetch();await route.abort()},{times:1});
   }
   await page.tap('#post-payment');
   if(interrupt){
     await heading('Recuperar pago');
     await page.reload();
     await page.tap('.payment-recovery button');
     await heading('Recuperar pago');
     await page.tap('#post-payment');
   }
   await heading('Pago registrado');
   await page.tap('#inbound [data-op]');
   assert.match(await page.innerText('#account-detail'),/Sin cambio de stock/);
   await close();
   const w=await state(),entry=payments(w)[0];
   assert.equal(owed(w),owed(current)-Number(amount)*100);
   assert.equal(quantity(w,stock),quantity(current,stock));
   assert.equal(balance(w),balance(current)-(kind==='CASH'?Number(amount):0));
   assert.equal(w.operations.length,current.operations.length+1);
   assert.equal(entry.stock.length,0);
   assert.equal(entry.cash.length,kind==='CASH'?1:0);
   assert.equal(entry.supplierPayment.allocations[0].purchaseId,id);
   assert.equal(entry.supplierPayment.allocations.length,1);
   assert.equal(findOrder(w,id).purchase.total,findOrder(current,id).purchase.total);
   console.log('Pago OK',kind,amount,'saldo',balance(w),'stock',quantity(w,stock),'deuda',owed(w)/100);
   current=w;
 };
 if(apply){
   await sendPayment('CASH','100',!remote);
   await sendPayment('TRANSFER','52',false);
 }
 await page.reload();
 await page.locator('.supplier-name').waitFor();
 await same(current);
 await capture('cuenta');
 const report=XLSX.read(await readFile(await download('.payables [data-export]')));
 assert.deepEqual(report.SheetNames,['Resumen','Movimientos','Deudas','Aplicaciones']);
 const rows=XLSX.utils.sheet_to_json(report.Sheets.Resumen);
 assert.equal(rows.length,1);
 assert.equal(Number(rows[0]['Saldo pendiente']),owed(current)/100);
 await page.setViewportSize({width:320,height:680});
 await capture('cuenta-320');
 if(owed(current)){
   await page.tap('.payables .inbound-actions [data-settle]');
   await page.tap('#settle-full');
   await page.selectOption('#debt-method','TRANSFER');
   await page.tap('#debt-review');
   await heading('Revisá el pago');
   await fit('pago-320');
   await close();
   await same(current);
 }
 if(apply&&!remote){
   await sendPayment('TRANSFER','100',false);
   assert.equal(await page.locator(button).count(),0);
   assert.equal(owed(current),owed(initial));
 }
 await page.setViewportSize({width:390,height:844});
 await module('compras');
 await page.locator('.purchases').waitFor();
 await capture('compras');
 await module('proveedores');
 await page.tap('[data-statement="'+supplier+'"]');
 await page.locator('.supplier-name').waitFor();
 await module('cuentas');
 await page.locator(account).waitFor();
 await capture('saldos');
 if(!remote){
   await page.tap('button[data-theme]');
   await page.waitForLoadState('networkidle');
   await page.tap(account);
   await page.locator('.supplier-name').waitFor();
   await capture('oscuro');
   await page.tap('button[data-theme]');
   await page.waitForLoadState('networkidle');
 }
 await module('caja');
 await capture('caja');
 await same(current);
 assert.deepEqual(errors,[]);
 console.log('OK · cuentas corrientes, Excel, deuda y caja', {remote,apply,pending:owed(current)/100});
}catch(error){
 if(page){
   await page.screenshot({path:join(dir,'error.png')}).catch(()=>{});
   console.error((await page.locator('#inbound .supply-error').allTextContents().catch(()=>[])).join(' ').slice(0,150));
 }
 console.error(String(error.stack).replace(/_vercel_share=[^&\s"]+/g,'acceso-privado').slice(0,750));
 process.exitCode=1;
}finally{await browser?.close();server?.kill();}
