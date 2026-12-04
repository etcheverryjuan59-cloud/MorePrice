import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as XLSX from 'xlsx';
import {chromium} from 'playwright-core';
const fixture=JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE,'utf8'));
const origin=process.env.MORE_PRICE_ORIGIN;
const browser=await chromium.launch({executablePath:process.env.MORE_PRICE_CHROMIUM,headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(60000);
 page.on('pageerror',error=>console.error(error.message));
 await page.goto(origin+'/app',{waitUntil:'domcontentloaded'});
 await page.locator('[name=email]').fill(fixture.users.admin.email);
 await page.locator('[name=password]').fill(process.env.MORE_PRICE_ADMIN_PASSWORD);
 await page.locator('#login [type=submit]').click();
 await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
 const eventUrl=origin+'/app?evento='+fixture.eventId+'&vista=';
 await page.goto(eventUrl+'inventario');
 await page.getByRole('button',{name:'Reponer stock desde archivo'}).click();
 const fixtureFile=(rows)=>{
   const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Stock');
   return {name:'stock-qa.xlsx',mimeType:'application/octet-stream',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})};
 };
 const read=page.locator('#import-file');
 const tooBig=fixtureFile([['Código','Cantidad'],...Array.from({length:1001},()=>['QA','1'])]);
 for(let i=0;i<2;i++){
   const response=page.waitForResponse(r=>r.url().endsWith('/imports/extract'));
   await read.setInputFiles(tooBig);
   assert.equal((await response).status(),422);
   await page.getByText(/Dividí la hoja/).waitFor();
 }
 await read.setInputFiles(fixtureFile([['Código','Cantidad','Precio incluye IVA'],['PRUEBA-UX','2','Sí'],['','','']]));
 await page.locator('[name=sku]').selectOption('0');
 await page.locator('[name=quantity]').selectOption('1');
 await page.locator('[name=unitPrice]').selectOption('2');
 assert.match(await page.locator('#sample-unitPrice').textContent(),/Sí.*importe/);
 await page.getByRole('button',{name:'Validar y previsualizar'}).click();
 await page.getByText(/No hay ingresos listos/).waitFor();
 assert.match(await page.locator('#import-preview').innerText(),/Fila vacía \(1\)/);
 assert(await page.locator('#import-confirm').isDisabled());
 await page.getByText('Ver detalle por fila').click();
 await page.getByRole('cell',{name:'PRUEBA-UX'}).waitFor();
 await page.locator('[name=unitPrice]').selectOption('');
 assert.equal(await page.locator('#import-confirm').count(),0);
 await page.goto(eventUrl+'venta');
 await page.getByRole('link',{name:'Historial de ventas'}).waitFor();
 await page.locator('.product:enabled').first().click();
 const pay=page.locator('[data-pay]');
 assert.match(await pay.innerText(),/Cobrar UYU [\d.,]+ en efectivo/);
 let keys=[];
 await page.route('**/sales/cash',async route=>{
   keys.push(route.request().headers()['idempotency-key']);
   if(keys.length===1)return route.abort();
   return route.fulfill({json:{total:route.request().postDataJSON().amount,currency:'UYU',operationId:'prueba-local'}});
 });
 await pay.click();await page.getByRole('button',{name:'Consultar cobro'}).click();
 await page.getByRole('heading',{name:'Venta confirmada'}).waitFor();
 assert.equal(keys.length,2);assert(keys[0] && keys[0]===keys[1]);
 console.log('OK: dos extracciones, mapeo y diagnóstico reales, cobro simulado con la misma clave.');
}finally{await browser.close();}
