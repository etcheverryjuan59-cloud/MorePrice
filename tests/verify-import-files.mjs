
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {extractDocument} from '../backend/import-document.ts';
import {chromium} from 'playwright-core';
const table=[['Codigo','Cantidad'],['001','2,500']];
const book=XLSX.utils.book_new();
XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(table),'Stock');
for(const ext of ['xls','xlsx']){
 const bytes=XLSX.write(book,{type:'buffer',bookType:ext==='xls'?'biff8':'xlsx'});
 const result=await extractDocument('stock.'+ext,bytes);
 assert.deepEqual(result[0].rows,table);
}
book.Sheets.Stock.A2={t:'n',v:1,z:'000'};
book.Sheets.Stock.B2={t:'n',v:1500.25,z:'#,##0'};
const numeric=await extractDocument('compra.xlsx',XLSX.write(book,{type:'buffer',bookType:'xlsx'}),true);
assert.deepEqual(numeric[0].rows[1],['001','1500.25']);
book.Sheets.Stock.B2={t:'n',v:2,f:'1+1'};
await assert.rejects(extractDocument('formula.xlsx',XLSX.write(book,{type:'buffer',bookType:'xlsx'})),/fórmulas/);
await assert.rejects(extractDocument('invalido.xlsx',Buffer.from('texto')),/formato/);
await assert.rejects(extractDocument('grande.pdf',Buffer.alloc(2*1024*1024+1)),/2 MB/);
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try{
 const page=await browser.newPage();
 await page.setContent('<table><tr><td>Codigo</td><td>Cantidad</td></tr><tr><td>001</td><td>2.500</td></tr></table>');
 const pdf=await page.pdf();
 const result=await extractDocument('stock.pdf',pdf);
 assert(result[0].rows.flat().includes('001'));
 assert(result[0].rows.flat().includes('2.500'));
 await page.setContent('<div style="height:100px"></div>');
 await assert.rejects(extractDocument('vacio.pdf',await page.pdf()),/OCR/);
}finally{await browser.close();}
console.log('OK: XLS, XLSX, PDF texto, PDF vacío, fórmulas, formato y tamaño');
