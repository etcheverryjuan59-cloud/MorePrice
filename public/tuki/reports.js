// Los datos proceden del mismo evento y filtro que la tabla visible.
import {ledgerOperations,periodOps} from '../views.js';

const localTime = new Intl.DateTimeFormat('es-UY', {
  timeZone:'America/Montevideo', dateStyle:'short', timeStyle:'medium'
});
const timestamp = op => localTime.format(new Date(op.at));
const kinds = {SALE:'Venta', STOCK_RECEIPT:'Reposición', OPENING_STOCK:'Carga inicial', STOCK_ADJUSTMENT:'Ajuste', PURCHASE:'Compra a proveedor', STOCK_IMPORT:'Importación de productos'};
const methods = {CASH:'Efectivo', DEBIT:'Débito', CREDIT:'Crédito', QR:'QR', TRANSFER:'Transferencia', OTHER:'Otro'};
// Excel conserva hasta 15 dígitos significativos. Guardar los importes mayores como texto exacto.
function decimal(value){
  if(value == null || value === '') return '';
  const text=String(value);
  const digits=text.replace(/^-?0*/, '').replace('.', '').replace(/^0+/, '');
  return digits.length<=15 && Number.isFinite(Number(text)) ? Number(text) : text;
}

export function buildReport(s, XLSX){
  const {event,products}=s.w;
  const book=XLSX.utils.book_new();
  function add(title,headers,rows){
    const sheet=XLSX.utils.aoa_to_sheet([headers,...rows]);
    const widths=headers.map(h=>h.length+3);
    for(const [key,cell] of Object.entries(sheet)){
      if(key.startsWith('!'))continue;
      const column=XLSX.utils.decode_cell(key).c;
      widths[column]=Math.min(54,Math.max(widths[column],String(cell.v).length+2));
      if(cell.t==='n')cell.z='#,##0.00##';
    }
    sheet['!cols']=widths.map(wch=>({wch}));
    sheet['!autofilter']={ref:sheet['!ref']};
    XLSX.utils.book_append_sheet(book,sheet,title);
  }
  if(s.view==='inventario'){
    add('Inventario',['Evento','Código','Producto','Unidad','Stock actual','Vendido','Precio con IVA','Moneda','IVA (%)','ID de producto'],
      products.map(p=>[event.name,p.sku??'',p.name,p.unit,decimal(p.quantity),decimal(p.soldQuantity),decimal(p.price),p.currency,decimal(p.taxRate),p.id]));
    return book;
  }

  const ops=s.view==='compras'?periodOps(s).filter(o=>o.purchase):ledgerOperations(s);
  const common=['Fecha y hora (Uruguay)','Evento','Operación'];
  const base=o=>[timestamp(o),event.name,o.id];
  if(s.view==='compras'){
    add('Compras',[...common,'Proveedor','Responsable','Medio de pago','Moneda','Importe','Salida de efectivo'],
      ops.map(o=>[...base(o),o.purchase.supplierName,o.operator,methods[o.purchase.payment],event.currency,
        decimal(o.purchase.total),o.purchase.payment==='CASH'?decimal(o.purchase.total):0]));
    add('Productos',[...common,'Proveedor','Producto','Cantidad','Costo unitario','Importe'],ops.flatMap(o=>
      o.purchase.items.map(i=>[...base(o),o.purchase.supplierName,o.stock.find(m=>m.id===i.productId)?.name,
        decimal(i.quantity),decimal(i.unitCost),decimal(i.total)])));
    return book;
  }
  if(s.view==='ventas'){
    add('Ventas',[...common,'Ticket','Responsable','Moneda','Total','Cliente'],
      ops.map(o=>[...base(o),o.saleId,o.operator,o.currency,decimal(o.total),o.customer||'']));
    add('Artículos',[...common,'Ticket','Producto','Cantidad','Moneda','Precio unitario','Importe','ID de producto'],
      ops.flatMap(o=>o.items.map(i=>[...base(o),o.saleId,i.name,decimal(i.quantity),o.currency,decimal(i.price),decimal(i.amount),i.id])));
    add('Cobros',[...common,'Ticket','Medio de pago','Moneda','Importe','ID de pago'],
      ops.flatMap(o=>o.payments.map(p=>[...base(o),o.saleId,methods[p.method]||p.method,p.currency,decimal(p.amount),p.id])));
    return book;
  }
  const cashOnly=s.view==='caja';
  const rows=[];
  for(const op of ops){
    const movement=(scope,m)=>rows.push([
      timestamp(op),event.name,scope,kinds[op.type]||op.type,m.name,
      decimal(m.delta),decimal(m.before),decimal(m.after),m.sequence,op.operator,
      op.reason||'',op.id,m.currency||'',m.id
    ]);
    if(!cashOnly)for(const m of op.stock)movement('STOCK',m);
    for(const m of op.cash)if(!cashOnly||m.type==='CASH')movement(m.type==='CASH'?'CAJA':'CUENTA',m);
  }
  add(cashOnly?'Caja':'Movimientos',['Fecha y hora (Uruguay)','Evento','Ámbito','Tipo de operación','Producto o cuenta',
    'Variación','Antes','Después','Secuencia','Usuario','Motivo','Operación','Moneda','ID de producto o cuenta'],rows);
  if(!cashOnly)add('Operaciones',[...common,'Tipo','Responsable','Motivo','Ticket','Moneda','Total de venta'],
    ops.map(o=>[...base(o),kinds[o.type]||o.type,o.operator,o.reason||'',o.saleId||'',o.currency||'',decimal(o.total)]));
  return book;
}

let loading;
async function workbookLibrary(){
  if(window.XLSX)return window.XLSX;
  loading??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/tuki/assets/xlsx.full.min.js';
    script.onerror=()=>{
      loading=undefined;
      script.remove();
      reject(new Error('No se pudo cargar Excel. Volvé a intentar.'));
    };
    script.onload=()=>window.XLSX?resolve(window.XLSX):script.onerror();
    document.head.append(script);
  });
  return loading;
}

export async function downloadReport(s){
  const XLSX=await workbookLibrary();
  const book=buildReport(s,XLSX);
  const period=s.view==='inventario'?'actual':s.view==='caja'&&s.filter==='saldo'?'saldo':s.period==='hoy'?'hoy':'evento';
  const eventName=s.w.event.name.replace(/[^\p{L}\p{N}-]+/gu,'_').slice(0,48);
  XLSX.writeFile(book,'Tuki_'+eventName+'_'+book.SheetNames[0]+'_'+period+'.xlsx',{compression:true});
}
