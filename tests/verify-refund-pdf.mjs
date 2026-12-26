import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

const saleId='019ce123-4457-7890-a172-a04a8e890201';
const originalId='019ce123-4457-7890-a172-a04a8e890200';
const w={event:{name:'Tuki · Barra de prueba'},accounts:[{id:'cash',name:'Caja de barra'}],
  operations:[{id:originalId,saleId,total:'420.0000'}]};
const sample={
  id:'019ce123-4457-7890-a172-a04a8e890231',at:'2026-12-27T01:40:23Z',operator:'Lucía Pérez',type:'SALE_RETURN',
  refund:{saleId,originalId,kind:'RETURN',shiftId:'019ce123-4457-7890-a172-a04a8e890211',accountId:'cash',
    reason:'El cliente devolvió dos botellas. Una tiene el envase dañado.',amount:'220.0000',full:false,
    items:[
      {name:'Coca-Cola Original 600 ml',quantity:'1.000',price:'110',amount:'110',restock:true},
      {name:'Sprite Lima limón 600 ml',quantity:'1.000',price:'110',amount:'110',restock:false}
    ]}
};

async function inspect(data){
  const task=getDocument({data:Uint8Array.from(Buffer.from(data,'base64')),verbosity:0});
  const pages=[];
  try{
    const pdf=await task.promise;
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const mm=72/25.4;
      const {width,height}=page.getViewport({scale:1});
      assert(Math.abs(width/mm-80)<.1&&height/mm>=84&&height/mm<=190.1,'Rollo de 80 mm');
      const parts=(await page.getTextContent()).items.filter(t=>t.str?.trim());
      for(const part of parts){
        const [x,y]=part.transform.slice(4);
        assert(x>=4*mm&&x+part.width<=width-4*mm,'Margen horizontal · '+part.str);
        assert(y>4*mm&&y+part.height<height-3*mm,'Margen vertical · '+part.str);
        assert(part.height>=5.5,'Tamaño de texto · '+part.str);
      }
      const text=parts.map(t=>t.str).join(' ').replace(/\s+/g,' ');
      for(const expected of ['Tuki','Comprobante',sample.id,'Venta original',saleId,
          '26/12/2026 · 22:40:23','Demostrativo · Sin valor fiscal',i+' / '+pdf.numPages]){
        assert(text.includes(expected),expected);
      }
      assert.equal(text.includes('REINTEGRO'),i===pdf.numPages);
      pages.push(text);
    }
  }finally{await task.destroy();}
  return pages;
}

const browser=await chromium.launch({
  executablePath:process.env.MORE_PRICE_CHROMIUM,
  channel:!process.env.MORE_PRICE_CHROMIUM&&process.platform==='win32'?'msedge':undefined,
  headless:true,args:['--disable-gpu']
});
try{
  const page=await browser.newPage();
  await page.route(/^https?:/,route=>route.abort());
  await page.addScriptTag({path:fileURLToPath(new URL('../public/tuki/assets/jspdf.umd.min.js',import.meta.url))});
  await page.evaluate(async source=>{
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try{window.refundPDF=(await import(url)).refundPDF;}
    finally{URL.revokeObjectURL(url);}
  },await readFile(new URL('../public/tuki/refund-pdf.js',import.meta.url),'utf8'));
  async function render(op){
    const data=await page.evaluate(([w,o])=>window.refundPDF(w,o).output('datauristring').split(',')[1],[w,op]);
    return inspect(data);
  }
  const simple=await render(sample);
  assert.equal(simple.length,1);
  for(const expected of ['DEVOLUCIÓN PARCIAL',w.event.name,sample.operator,w.accounts[0].name,'#8E890211',
    sample.refund.reason,'Coca-Cola Original 600 ml','Sprite Lima limón 600 ml','Vuelve al stock',
    'Sin reposición','1 × 110,00','En efectivo','UYU 220,00'])assert(simple[0].includes(expected),expected);
  const voidOp={...sample,type:'SALE_VOID',refund:{...sample.refund,kind:'VOID',full:true,
    reason:'Cobro duplicado',amount:'420',items:[{...sample.refund.items[0],price:'105',quantity:'4',amount:'420'}]}};
  assert.match((await render(voidOp))[0],/ANULACIÓN TOTAL.*4 × 105,00.*UYU 420,00/);
  const last={...sample,refund:{...sample.refund,full:true,amount:'0.0031',
    items:[{...sample.refund.items[0],price:'3.1000',quantity:'0.001',amount:'0.0031'}]}};
  assert.match((await render(last))[0],/DEVOLUCIÓN DEL SALDO.*0,001 × 3,10.*UYU 0,0031/);
  const many={...voidOp,refund:{...voidOp.refund,full:false,reason:'Explicación del ajuste. '.repeat(20),
    amount:'98765432109876.5432',items:Array.from({length:22},(_,i)=>({
      name:'Producto-'+String(i).padStart(2,'0')+' · Bebida importada con nombre extenso 1,5 litros',
      quantity:'1.000',price:'100',amount:'100',restock:true
    }))}};
  many.refund.items[0].price=many.refund.items[0].amount='98765432107776.5432';
  const pages=await render(many);
  assert(pages.length>2);
  assert(pages.every(t=>t.includes('ANULACIÓN PARCIAL')));
  const text=pages.join(' ');
  assert(text.includes('UYU 98.765.432.109.876,5432'));
  assert.equal(text.match(/98\.765\.432\.107\.776,5432/g).length,2);
  assert.deepEqual(text.match(/Producto-\d{2}/g),many.refund.items.map(row=>row.name.split(' ')[0]));
  console.log('OK · comprobante de devolución y anulación, 80 mm, saldo restante, hora de Uruguay y '+pages.length+' páginas sin cortes');
}finally{await browser.close();}
