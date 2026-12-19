import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

const sample={
  event:'Festival de la Rambla',account:'Caja de barra',currency:'UYU',shiftId:'019cb323-4457-7890-a172-a04a8e890201',
  openedAt:'2026-12-19T01:30:00Z',closedAt:'2026-12-19T06:25:30Z',openedBy:'Lucía Núñez',closedBy:'Mateo Suárez',
  opening:'1200.0000',sales:'985.1234',income:'30',purchases:'150',supplierPayments:'95.1200',withdrawals:'200',
  other:'-20.0034',expected:'1750',counted:'1740.0000',difference:'-10.0000',reason:'Faltaron diez pesos al recontar el cambio.',
  denominations:{1000:1,500:1,200:1,20:2,10:0},movements:[
    ['Venta en efectivo','985.1234','2185.1234'],
    ['Ingreso de cambio','30','2215.1234'],
    ['Compra a Distribuidora del Plata','-150','2065.1234'],
    ['Pago a Malta Sur','-95.12','1970.0034'],
    ['Retiro para depósito','-200','1770.0034'],
    ['Ajuste de efectivo','-20.0034','1750']
  ].map(([reason,delta,balance],i)=>({
    reason,delta,balance,sequence:String(30+i),operator:'Andrés Pérez',at:'2026-12-19T0'+(i+1)+':45:30Z'
  }))
};

async function inspect(bytes,report){
  const task=getDocument({data:Uint8Array.from(bytes),verbosity:0});
  const pages=[];
  try{
    const pdf=await task.promise;
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const mm=72/25.4;
      const {width,height}=page.getViewport({scale:1});
      assert(Math.abs(width/mm-210)<.1&&Math.abs(height/mm-297)<.1,'A4 vertical');
      const lines=(await page.getTextContent()).items.filter(t=>t.str?.trim());
      for(const item of lines){
        const [x,y]=item.transform.slice(4);
        assert(x>=14*mm&&x+item.width<=width-14*mm,'Fuera del margen horizontal · '+item.str);
        assert(y>7*mm&&y+item.height<height-8*mm,'Fuera del margen vertical · '+item.str);
        assert(item.height>5.5,'Texto demasiado pequeño · '+item.str);
      }
      const text=lines.map(t=>t.str).join(' ').replace(/\s+/g,' ');
      for(const expected of ['Tuki','CIERRE DE CAJA',report.shiftId,'Demostrativo · Sin valor fiscal',i+' / '+pdf.numPages]){
        assert(text.includes(expected),expected);
      }
      assert.equal(text.includes('Firma de quien cierra la caja'),i===pdf.numPages);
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
    try{window.shiftPDF=(await import(url)).shiftPDF;}
    finally{URL.revokeObjectURL(url);}
  },await readFile(new URL('../public/tuki/shift-pdf.js',import.meta.url),'utf8'));
  async function render(report){
    const data=await page.evaluate(r=>window.shiftPDF(r).output('datauristring').split(',')[1],report);
    return inspect(Buffer.from(data,'base64'),report);
  }
  const simple=await render(sample);
  assert.equal(simple.length,1);
  for(const item of [sample.event,sample.account,sample.openedBy,sample.closedBy,'18/12/2026 · 22:30:00',
    '19/12/2026 · 03:25:30','Fondo de apertura','1.200,00','Ventas en efectivo','+985,1234','Otros ingresos',
    'Compras en efectivo','-150,00','Pagos a proveedores','-95,12','Retiros','-200,00','Otros movimientos',
    '-20,0034','Esperado','1.750,00','Contado','1.740,00','Diferencia','-10,00','Faltante',sample.reason,
    'Billetes y monedas','20,00 2 40,00','Andrés Pérez','30 18/12/2026 22:45:30','35 19/12/2026 03:45:30',
    ...sample.movements.map(m=>m.reason)])assert(simple[0].includes(item),item);
  const exact=await render({...sample,opening:'99999999999999.9999',expected:'99999999999999.9999',counted:'99999999999999.9999',
    difference:'0',sales:'0',income:'0',purchases:'0',supplierPayments:'0',withdrawals:'0',other:'0',
    reason:'',denominations:null,movements:[]});
  assert.equal(exact.length,1);
  assert(exact[0].includes('99.999.999.999.999,9999'));
  assert.match(exact[0],/Caja cuadrada.*Sin movimientos en el turno/);
  assert.doesNotMatch(exact[0],/Billetes y monedas|Motivo|-0,00/);

  const long={...sample,event:'Festival de música y gastronomía · '.repeat(5),account:'Barra lateral '.repeat(7),
    openedBy:'Persona de apertura '.repeat(7),closedBy:'Persona de cierre '.repeat(7),
    reason:'Se revisó el cambio y se validó la diferencia con la encargada de la barra. '.repeat(8),
    difference:'0.0010',counted:'1750.001',denominations:null,
    movements:Array.from({length:60},(_,i)=>({...sample.movements[0],sequence:String(i+1),delta:'-42.0050',
      balance:'12345678901234.5678',reason:'Recibo-'+String(i).padStart(3,'0')+' · '+
        (i===18?'Concepto excepcionalmente extenso. '.repeat(80):'Pago de bebidas al proveedor Distribuidora del Plata'),
      operator:'Ana Lucía de los Ángeles Martínez García'}))};
  const multiple=await render(long);
  assert(multiple.length>2);
  const text=multiple.join(' ');
  assert.match(text,/\+0,001 Sobrante/);
  assert.equal(text.match(/-42,005/g)?.length,long.movements.length);
  assert.equal(text.match(/12\.345\.678\.901\.234,5678/g)?.length,long.movements.length);
  assert.deepEqual(text.match(/Recibo-\d{3}/g),long.movements.map(m=>m.reason.split(' ')[0]));
  assert(multiple.slice(1).every(p=>p.includes('Concepto y responsable')));
  console.log('OK · cierre A4, arqueo, billetes, hora uruguaya, importes exactos y '+multiple.length+' páginas sin perder movimientos');
}finally{await browser.close();}
