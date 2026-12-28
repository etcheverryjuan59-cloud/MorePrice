// Los datos proceden del mismo evento y filtro que la tabla visible.
import {ledgerOperations,periodOps} from '../views.js';
import {accountList,supplierStatement} from './payables.js';
import {scaled} from './supply-money.js';

const localTime = new Intl.DateTimeFormat('es-UY', {
  timeZone:'America/Montevideo', dateStyle:'short', timeStyle:'medium'
});
const timestamp = op => localTime.format(new Date(op.at));
const kinds = {SALE_RETURN:'Devolución',SALE_VOID:'Anulación',CASH_OPEN:'Apertura de turno',CASH_CLOSE:'Cierre de turno',CASH_IN:'Ingreso de caja',CASH_OUT:'Retiro de caja',SALE:'Venta', STOCK_RECEIPT:'Reposición', OPENING_STOCK:'Carga inicial', STOCK_ADJUSTMENT:'Ajuste', PURCHASE:'Compra a proveedor', STOCK_IMPORT:'Importación de productos', SUPPLIER_PAYMENT:'Pago a proveedor'};
const methods = {CASH:'Efectivo', DEBIT:'Débito', CREDIT:'Crédito', QR:'QR', TRANSFER:'Transferencia', OTHER:'Otro'};
// Excel conserva hasta 15 dígitos significativos. Guardar los importes mayores como texto exacto.
function decimal(value){
  if(value == null || value === '') return '';
  const text=String(value);
  const digits=text.replace(/^-?0*/, '').replace('.', '').replace(/^0+/, '');
  return digits.length<=15 && Number.isFinite(Number(text)) ? Number(text) : text;
}

export function buildReport(s, XLSX){
  if(s.w.cashier)throw Error('Permiso insuficiente.');
  const {event,products}=s.w;
  const book=XLSX.utils.book_new();
  const actors=s.w.drinks?.live?new Map(s.w.operations.map(o=>[o.id,o.operatorId])):null;
  function add(title,headers,rows){
    const column=headers.findIndex(key=>['Operación','Operación de pago'].includes(key));
    if(actors&&column>=0){
      headers.push('ID de responsable');
      for(const row of rows)row.push(actors.get(row[column])||'');
    }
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

  const common=['Fecha y hora (Uruguay)','Evento','Operación'];
  const base=o=>[timestamp(o),event.name,o.id];
  if(s.view==='cuentas'){
    const accounts=accountList(s);
    add('Resumen',['Evento','Proveedor','Moneda','Compras a crédito','Pagos','Saldo pendiente','Vencimiento más antiguo','ID de proveedor'],
      accounts.map(a=>[event.name,a.name,event.currency,decimal(a.charged),decimal(a.paid),decimal(a.balance),
        a.debts.map(d=>d.operation.purchase.dueDate).filter(Boolean).sort()[0]||'',a.id]));
    add('Movimientos',[...common,'Proveedor','Tipo','Responsable','Medio de pago','Moneda','Cargo','Pago','Saldo posterior','Vencimiento','ID de proveedor'],
      accounts.flatMap(a=>a.entries.map(({operation:o,charge,payment,balance})=>[
        ...base(o),a.name,o.purchase?'Compra a crédito':'Pago a proveedor',o.operator,
        methods[(o.purchase||o.supplierPayment).payment],event.currency,
        decimal(charge),decimal(payment),decimal(balance),o.purchase?.dueDate||'',a.id])));
    add('Deudas',[...common,'Proveedor','Vencimiento','Responsable','Moneda','Importe','Pagado','Saldo pendiente','ID de proveedor'],
      accounts.flatMap(a=>a.debts.map(({operation:o,paid,pending})=>[
        ...base(o),a.name,o.purchase.dueDate||'',o.operator,event.currency,decimal(o.purchase.total),decimal(paid),decimal(pending),a.id])));
    add('Aplicaciones',['Fecha y hora (Uruguay)','Evento','Operación de pago','Proveedor','Operación de compra','Medio de pago','Responsable','Moneda','Importe aplicado','ID de proveedor'],
      accounts.flatMap(a=>a.entries.flatMap(({operation:o})=>(o.supplierPayment?.allocations??[]).map(item=>[
        ...base(o),a.name,item.purchaseId,methods[o.supplierPayment.payment],o.operator,event.currency,decimal(item.amount),a.id]))));
    return book;
  }
  const ops=s.view==='compras'?periodOps(s).filter(o=>o.purchase):ledgerOperations(s);
  if(s.view==='compras'){
    // El período filtra compras, pero el saldo es el actual e incluye todos los pagos.
    const pending=new Map();
    const suppliers=new Set(ops.filter(o=>o.purchase.payment==='CREDIT').map(o=>o.purchase.supplierId));
    for(const id of suppliers){
      for(const debt of supplierStatement(s.w,id).debts)pending.set(debt.operation.id,debt.pending);
    }
    add('Compras',[...common,'Proveedor','Responsable','Medio de pago','Moneda','Importe','Salida de efectivo','Vencimiento','Saldo pendiente'],
      ops.map(o=>[...base(o),o.purchase.supplierName,o.operator,methods[o.purchase.payment],event.currency,
        decimal(o.purchase.total),o.purchase.payment==='CASH'?decimal(o.purchase.total):0,o.purchase.dueDate||'',decimal(pending.get(o.id)??0)]));
    add('Productos',[...common,'Proveedor','Producto','Cantidad','Costo unitario','Importe'],ops.flatMap(o=>
      o.purchase.items.map(i=>[...base(o),o.purchase.supplierName,o.stock.find(m=>m.id===i.productId)?.name,
        decimal(i.quantity),decimal(i.unitCost),decimal(i.total)])));
    return book;
  }
  if(s.view==='ventas'){
    if(s.w.drinks?.shifts){
      const corrections=periodOps(s).filter(o=>o.refund);
      const gross=ops.reduce((sum,o)=>sum+scaled(o.total,4),0n);
      const refunds=corrections.reduce((sum,o)=>sum+scaled(o.refund.amount,4),0n);
      const money=n=>decimal((n<0n?'-':'')+(n<0n?-n:n)/10000n+'.'+String((n<0n?-n:n)%10000n).padStart(4,'0'));
      add('Resumen',['Evento','Moneda','Ventas brutas','Reintegros','Ventas netas'],
        [[event.name,event.currency,money(gross),money(refunds),money(gross-refunds)]]);
      add('Reintegros',[...common,'Ticket original','Tipo','Responsable','Motivo','Moneda','Importe','Turno'],
        corrections.map(o=>[...base(o),o.refund.saleId,kinds[o.type],o.operator,o.refund.reason,event.currency,decimal(o.refund.amount),o.refund.shiftId]));
      add('Detalle de reintegros',[...common,'Ticket original','Producto','Cantidad','Precio histórico','Importe','Vuelve al stock'],
        corrections.flatMap(o=>o.refund.items.map(i=>[...base(o),o.refund.saleId,i.name,decimal(i.quantity),decimal(i.price),decimal(i.amount),i.restock?'Sí':'No'])));
    }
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
  if(s.w.cashier)throw Error('Permiso insuficiente.');
  const XLSX=await workbookLibrary();
  const book=buildReport(s,XLSX);
  const period=['inventario','cuentas'].includes(s.view)?'actual':s.view==='caja'&&s.filter==='saldo'?'saldo':s.period==='hoy'?'hoy':'evento';
  const eventName=s.w.event.name.replace(/[^\p{L}\p{N}-]+/gu,'_').slice(0,48);
  const label=s.view==='cuentas'?'Cuentas_corrientes':book.SheetNames[0];
  XLSX.writeFile(book,'Tuki_'+eventName+'_'+label+'_'+period+'.xlsx',{compression:true});
}
