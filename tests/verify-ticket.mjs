import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

// El mismo jsPDF local que Tuki entrega al navegador, sin red ni base de datos.
const scope={atob,btoa,clearTimeout,setTimeout,navigator:{userAgent:'Tuki QA'}};
scope.window=scope;
scope.self=scope;
for(const path of ['assets/jspdf.umd.min.js','ticket.js']){
  runInNewContext(await readFile(new URL('../public/tuki/'+path,import.meta.url),'utf8'),scope);
}
const RealPDF=scope.jspdf.jsPDF;
let saved;
scope.jspdf.jsPDF=function(options){
  const pdf=new RealPDF(options);
  pdf.save=filename=>{saved={filename,bytes:new Uint8Array(pdf.output('arraybuffer'))};};
  return pdf;
};

async function ticket(sale) {
  saved=undefined;
  scope.downloadTukiTicket(sale);
  assert.equal(saved.filename,'Tuki_Ticket_'+sale.id+'.pdf');
  const task=getDocument({data:saved.bytes.slice(),verbosity:0});
  const pages=[];
  try {
    const pdf=await task.promise;
    for(let i=1;i<=pdf.numPages;i++) {
      const page=await pdf.getPage(i);
      const mm=72/25.4;
      const {width,height}=page.getViewport({scale:1});
      assert(Math.abs(width/mm-80)<.01,'Papel térmico de 80 mm');
      const lines=(await page.getTextContent()).items.filter(item=>item.str?.trim());
      for(const item of lines) {
        const [x,y]=item.transform.slice(4);
        assert(x>=3.5*mm&&x+item.width<=width-3.5*mm,'Fuera de margen: '+item.str);
        assert(y>3*mm && y+item.height<=height-3*mm,'Fuera de página: '+item.str);
      }
      const text=lines.map(item=>item.str).join(' ').replace(/\s+/g,' ');
      assert.match(text,/TICKET DE VENTA/);
      assert.match(text,/Demostrativo · Sin valor fiscal/);
      assert(text.includes(i+' / '+pdf.numPages));
      assert(text.includes(sale.id));
      pages.push({text,mm:height/mm});
    }
  } finally {await task.destroy();}
  return pages;
}

const drinks={
  id:'V-0042',date:'2026-12-17 21:36',currency:'UYU',name:'Festival de la Rambla',
  customer:'Lucía Pereira',operator:'Barra Central',method:'efectivo',total:'990.0000',
  items:[
    {name:'Coca-Cola Original 600 ml',qty:2,price:'110.0000',amount:'220.0000'},
    {name:'Coca-Cola Sin azúcar 600 ml',qty:1,price:'110.0000',amount:'110.0000'},
    {name:'Pilsen Rubia 473 ml',qty:2,price:'170.0000',amount:'340.0000'},
    {name:'Gin tonic Clásico 450 ml',qty:1,price:'320.0000',amount:'320.0000'}
  ]
};
const sample=await ticket(drinks);
assert.equal(sample.length,1);
for(const expected of ['17/12/2026','21:36',drinks.name,drinks.customer,drinks.operator,'UYU 990,00','Efectivo',...drinks.items.map(i=>i.name)]){
  assert(sample[0].text.includes(expected),expected);
}
assert.doesNotMatch(sample[0].text,/IVA|Subtotal/);
if(process.argv.includes('--sample'))await writeFile(new URL('../../Tuki/Ticket-Bebidas.pdf',import.meta.url),saved.bytes);

const demo=await ticket({id:'V-009',date:'2026-12-17 19:05',currency:'UYU',name:'Tuki',method:'mercadopago',
  items:[{name:'Limonada',qty:1,price:100,amount:100}],subtotal:100,iva:22,rate:.22,total:122});
assert.equal(demo.length,1);
assert.match(demo[0].text,/Subtotal 100,00 IVA 22 % 22,00 TOTAL UYU 122,00 Forma de pago Mercado Pago/);
assert.doesNotMatch(demo[0].text,/Cliente|Atendió/);
assert(demo[0].mm<sample[0].mm);

const items=Array.from({length:23},(_,i)=>({
  name:'Bebida-'+String(i+1).padStart(2,'0')+' · Edición de verano con frutos rojos y almíbar artesanal',
  qty:'2,5',price:'74.0500',amount:'185.1250'
}));
const large=await ticket({...drinks,id:'01234567-1234-1234-1234-012345678901',
  date:'17/12/2026, 3:45:26 p. m.',name:'Festival de la Rambla · Encuentro de verano',
  items,method:'CASH',total:'4257.8750'});
assert(large.length>1);
assert.equal(large.map(p=>p.text).join(' ').match(/185,125/g).length,items.length);
assert(large.slice(0,-1).every(p=>!p.text.includes('TOTAL')));
assert.match(large.at(-1).text,/Bebida-23 .*TOTAL UYU 4\.257,875/);
for(const page of large) {
  assert.equal(page.text.match(/Bebida-/g)?.length,page.text.match(/74,05 c\/u/g)?.length);
  assert(page.mm<=190.01);
}
console.log('OK · Ticket térmico, 4 bebidas, IVA registrado, ventas sin desglose y '+large.length+' páginas con productos largos.');
