import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX from 'xlsx';
import {remaining} from '../public/tuki/refunds.js';

// El residuo se devuelve una sola vez, al agotar el importe original.
const historical={items:[{id:'a',quantity:'1.000',price:'1.0005',amount:'1.0005'}]};
assert.equal(remaining(historical,[])[0].refundFor(500n),5003n);
const partial={refund:{items:[{productId:'a',quantity:'0.500',amount:'0.5003'}]}};
assert.equal(remaining(historical,[partial])[0].refundFor(500n),5002n);
const remote=!!process.env.TUKI_BEVERAGE_PREVIEW;
const apply=!remote||process.argv.includes('--confirm-preview');
const origin=remote?process.env.TUKI_BEVERAGE_PREVIEW:'http://127.0.0.1:19022';
const url=new URL('/app?prueba=1&bebidas=1&vista=ventas',origin);
const dir=join(tmpdir(),remote?'tuki-refund-preview':'tuki-refund-local');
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
   const env={...process.env,PORT:'19022',MORE_PRICE_ORIGIN:origin,TUKI_SHIFT_EVENT:fixture.eventId,TUKI_PREVIEW_TRIAL_EVENT:fixture.eventId,VERCEL_ENV:'preview'};
   delete env.DATABASE_URL_UNPOOLED;
   server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env,stdio:['ignore','pipe','inherit'],windowsHide:true});
   await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor no disponible')})]);
 }
 browser=await chromium.launch({channel:'msedge',args:['--disable-gpu'],timeout:90000});
 page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(remote?45000:30000);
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
 await page.locator('.refund-list').waitFor();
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
 assert(initial.drinks.shifts);
 const info=(w)=>({balance:balance(w),stock:quantity(w,stock),sold:Number(w.products.find(p=>p.sku===stock).soldQuantity),
   open:w.operations.filter(o=>o.type==='CASH_OPEN').length-w.operations.filter(o=>o.type==='CASH_CLOSE').length,
   corrections:w.operations.filter(o=>o.refund).length});
 console.log('Inicio',info(initial));
 const pdfText=async(selector,file)=>{
   const pdf=await download(selector);
   const task=getDocument({data:new Uint8Array(await readFile(pdf)),disableFontFace:true,verbosity:0});
   try{
     const doc=await task.promise;
     const first=await doc.getPage(1);
     const content=(await first.getTextContent()).items.map(i=>i.str).join(' ');
     if(file)await (await import('node:fs/promises')).copyFile(pdf,join(dir,file+'.pdf'));
     return content;
   }finally{await task.destroy();}
 };
 const turn=async(action,value)=>{
   await page.tap('[data-shift="'+action+'"]');
   await page.fill('#shift-amount',String(value));
   await page.tap('#review-shift');
   await page.tap('#confirm-shift');
   await heading(action==='OPEN'?'Turno abierto':'Turno cerrado');
   await close();
 };
 const closePDF=id=>pdfText('.past-shift [data-shift-pdf="'+id+'"]');
 const shiftID=w=>w.operations.find(o=>o.type==='CASH_OPEN').id;
 const adjust=async(sale,kind,all,interrupt)=>{
   await page.fill('#refund-search',sale.saleId);
   await page.tap('[data-refund="'+sale.saleId+'"]');
   await page.selectOption('#refund-kind',kind);
   assert((await page.locator('[data-refund-qty]').boundingBox()).width>=100,'El campo de cantidad queda demasiado estrecho');
   await page.fill('#refund-reason',kind==='RETURN'?'Devolución de prueba · unidad sin abrir':'Corrección de prueba · cantidad duplicada');
   await page.fill('[data-refund-qty]','9999');
   assert(await page.isDisabled('#refund-review'));
   await page.fill('[data-refund-qty]','0');
   if(all)await page.tap('#refund-all');
   else{
     await page.tap('[data-step="1"]');
     await page.tap('[data-step="-1"]');
     assert(await page.isDisabled('#refund-review'));
     await page.tap('[data-step="1"]');
     await page.uncheck('.refund-restock input');
     assert.match(await page.innerText('.refund-subtotal'),/Sin reposición/);
     await page.check('.refund-restock input');
   }
   await fit('form-'+kind);
   await page.tap('#refund-review');
   await page.tap('#refund-back');
   await page.tap('#refund-review');
   assert.match(await page.innerText('#inbound'),all?/220,00/:/110,00/);
   await fit('revisar-'+kind);
   if(interrupt)await page.route('**/refunds',async r=>{await r.fetch();await r.abort()},{times:1});
   await page.tap('#refund-confirm');
   if(interrupt){
     await heading('Recuperar reintegro');
     await page.reload();
     await page.tap('[data-refund="retry"]');
     await page.tap('#refund-confirm');
   }
   await heading(kind==='RETURN'?'Devolución registrada':'Anulación registrada');
   await fit('exito-'+kind);
   const text=await pdfText('#inbound [data-refund-pdf]',kind);
   assert.match(text,kind==='RETURN'?/DEVOLUCIÓN PARCIAL/:/ANULACIÓN DEL SALDO/);
   assert(text.includes(sale.saleId));
   await close();
 };
 await capture('ventas');
 if(apply){
   const start=info(initial);
   const plus=n=>Number((start.balance+n).toFixed(4));
   assert.equal(start.open,0,'Se requiere caja cerrada para el escenario de prueba');
   assert(start.stock>=3);
   const item=initial.products.find(p=>p.sku===stock);
   assert.equal(Number(item.price),110);
   await module('caja');
   await turn('OPEN',start.balance);
   await module('venta');
   for(let i=0;i<3;i++)await page.tap('.product [data-add="'+item.id+'"]');
   await page.tap('[data-cart]');
   await page.tap('.order-sheet [data-pay]');
   await page.locator('.order-sheet [data-ticket]').waitFor();
   await page.tap('.order-sheet [data-next]');
   const sold=await state();
   const sale=sold.operations.find(o=>o.saleId&&!initial.operations.some(prev=>prev.id===o.id));
   assert(sale&&Number(sale.total)===330);
   const shiftA=shiftID(sold);
   assert.deepEqual(info(sold),{...start,open:1,balance:plus(330),stock:start.stock-3,sold:start.sold+3});
   await module('caja');
   await turn('CLOSE',balance(sold));
   const before=await closePDF(shiftA);
   console.log('Turno A cerrado',info(await state()));
   await module('ventas');
   await page.tap('[data-refund="'+sale.saleId+'"]');
   await page.tap('#inbound .cash-warning a');
   await turn('OPEN',balance(sold));
   await module('ventas');
   await adjust(sale,'RETURN',false,!remote);
   const returned=await state();
   console.log('Devolución',info(returned));
   assert.deepEqual(info(returned),{...start,open:1,balance:plus(220),stock:start.stock-2,sold:start.sold+2,corrections:start.corrections+1});
   await page.setViewportSize({width:320,height:740});
   await page.evaluate(()=>document.documentElement.dataset.theme='dark');
   await adjust(sale,'VOID',true,false);
   const final=await state();
   console.log('Anulación',info(final));
   assert.deepEqual(info(final),{...start,open:1,corrections:start.corrections+2});
   assert.equal(await page.locator('[data-refund="'+sale.saleId+'"]').count(),0);
   await capture('anulada');
   await module('caja');
   assert.match(await page.innerText('.cash-desk .shift-summary'),/Reintegros.*330,00/s);
   await turn('CLOSE',start.balance);
   const after=await closePDF(shiftA);
   assert.equal(before,after,'El PDF de A cambió');
   const current=await pdfText('.past-shift [data-shift-pdf="'+shiftID(final)+'"]','cierre-B');
   assert.match(current,/Reintegros.*-330,00/s);
   assert.deepEqual(info(await state()),{...start,corrections:start.corrections+2});
   console.log('Turno B cerrado, PDF de A intacto');
   await module('ventas');
 }
 const w=await state();
 const corrections=w.operations.filter(o=>o.refund);
 if(corrections.length){
   await page.tap('.cash-history-refunds summary');
   const op=corrections[0];
   const content=await pdfText('.cash-history-refunds [data-refund-pdf="'+op.id+'"]','reimpresion');
   assert(content.includes(op.refund.saleId));
   await page.tap('.refund-sale [data-op="'+op.refund.originalId+'"]');
   await page.locator('#detail [data-refund-pdf="'+op.id+'"]').waitFor();
   await close();
   const book=XLSX.read(await readFile(await download('.refund-list [data-export]')));
   const rows=name=>XLSX.utils.sheet_to_json(book.Sheets[name],{header:1});
   assert.equal(rows('Reintegros').length,corrections.length+1);
   assert.equal(Number(rows('Resumen')[1][3]).toFixed(4),corrections.reduce((sum,o)=>sum+Number(o.refund.amount),0).toFixed(4));
   await same(w);
 }
 await capture('historial');
 await page.setViewportSize({width:844,height:390});
 await capture('horizontal');
 assert.deepEqual(errors,[]);
 console.log('OK · ventas, reintegros, cierres, PDFs y Excel',{remote,apply});
}catch(error){
 if(page){
   await page.screenshot({path:join(dir,'error.png')}).catch(()=>{});
   console.error((await page.locator('#inbound .supply-error').allTextContents().catch(()=>[])).join(' ').slice(0,150));
 }
 console.error(String(error.stack).replace(/_vercel_share=[^&\s"]+/g,'acceso-privado').slice(0,750));
 process.exitCode=1;
}finally{await browser?.close();server?.kill();}
