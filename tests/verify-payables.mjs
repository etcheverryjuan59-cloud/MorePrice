import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {supplierStatement} from '../public/tuki/payables.js';
import {buildReport} from '../public/tuki/reports.js';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const names=['=Proveedor de prueba','Bebidas del Río','Sin movimientos','Histórico'];
const suppliers=names.map((name,i)=>({supplierId:id(100+i),name}));
const [a,b,c,d]=suppliers;
function operation(n){
  return {id:id(n),operator:'Lucía',at:'2025-12-01T03:00:'+String(n).padStart(2,'0')+'Z',
    status:'CONFIRMED',stock:[{id:'p1',name:'Bebida'}],cash:[]};
}
function purchase(n,v,total,dueDate,payment='CREDIT'){
  return {...operation(n),type:'PURCHASE',purchase:{
    supplierId:v.supplierId,supplierName:v.name,total,payment,dueDate,
    items:[{productId:'p1',quantity:'1.000',unitCost:total,total}]
  }};
}
function pay(n,v,payment,amount,balanceBefore,balanceAfter,allocations){
  return {...operation(n),type:'SUPPLIER_PAYMENT',operator:'Juan',stock:[],supplierPayment:{
    supplierId:v.supplierId,supplierName:v.name,payment,amount,balanceBefore,balanceAfter,
    allocations:allocations.map(([purchaseId,value])=>({purchaseId:id(purchaseId),amount:value}))
  }};
}

const first=purchase(1,a,'100.05','2025-12-02');
const second={...purchase(2,a,'12.34','2025-12-17'),at:first.at};
const third=purchase(3,a,'0.10');
const cash=pay(4,a,'CASH','103.20','112.49','9.29',[[1,'100.05'],[2,'3.15']]);
const transfer=pay(5,a,'TRANSFER','0.20','9.29','9.09',[[2,'0.20']]);
const w={event:{name:'Barra de prueba',currency:'UYU'},drinks:{suppliers:[b,a,c]},operations:[
  transfer,purchase(6,a,'20.00',undefined,'CASH'),purchase(7,a,'12.00',undefined,'TRANSFER'),
  purchase(8,b,'93071992547409.91','2026-01-15'),pay(9,b,'TRANSFER','0.01','93071992547409.91','93071992547409.90',[[8,'0.01']]),
  purchase(10,d,'15.00'),pay(11,d,'CASH','15.00','15.00','0.00',[[10,'15.00']]),
  cash,third,second,first
]};
const before=structuredClone(w);
const statement=supplierStatement(w,a.supplierId);
assert.deepEqual(statement,{
  charged:'112.49',paid:'103.40',balance:'9.09',
  debts:[{operation:second,paid:'3.35',pending:'8.99'},{operation:third,paid:'0.00',pending:'0.10'}],
  entries:[
    {operation:transfer,charge:'0.00',payment:'0.20',balance:'9.09'},
    {operation:cash,charge:'0.00',payment:'103.20',balance:'9.29'},
    {operation:third,charge:'0.10',payment:'0.00',balance:'112.49'},
    {operation:second,charge:'12.34',payment:'0.00',balance:'112.39'},
    {operation:first,charge:'100.05',payment:'0.00',balance:'100.05'}
  ]
});
assert.deepEqual(supplierStatement({...w,operations:[...w.operations].reverse()},a.supplierId),statement);
assert.equal(supplierStatement(w,b.supplierId).balance,'93071992547409.90');
assert.deepEqual(supplierStatement(w,c.supplierId),{charged:'0.00',paid:'0.00',balance:'0.00',entries:[],debts:[]});
assert.deepEqual(supplierStatement(w,d.supplierId).debts,[]);
assert.equal(supplierStatement(w,d.supplierId).entries.length,2);

function workbook(view,supplierId){
  const report=buildReport({w,view,supplierId,period:view==='cuentas'?'hoy':'evento'},XLSX);
  const bytes=XLSX.write(report,{type:'buffer',bookType:'xlsx'});
  const book=XLSX.read(bytes);
  return Object.fromEntries(book.SheetNames.map(sheet=>[sheet,XLSX.utils.sheet_to_json(book.Sheets[sheet])]));
}
const all=workbook('cuentas');
assert.deepEqual(Object.keys(all),['Resumen','Movimientos','Deudas','Aplicaciones']);
assert.equal(all.Resumen.length,4);
assert.equal(all.Resumen.find(r=>r.Proveedor===b.name)['Saldo pendiente'],'93071992547409.90');
assert.equal(all.Resumen.find(r=>r.Proveedor===d.name)['Saldo pendiente'],0);
assert.equal(all.Deudas.length,3);
const account=workbook('cuentas',a.supplierId);
for(const rows of Object.values(account)){
  assert(rows.every(row=>row.Proveedor===a.name&&row['ID de proveedor']===a.supplierId));
}
assert.equal(account.Resumen.length,1);
assert.equal(account.Resumen[0]['Saldo pendiente'],9.09);
assert.equal(account.Resumen[0]['Vencimiento más antiguo'],'2025-12-17');
assert.deepEqual(account.Movimientos.map(m=>m['Saldo posterior']),[9.09,9.29,112.49,112.39,100.05]);
assert.equal(account.Movimientos[0]['Medio de pago'],'Transferencia');
assert.equal(account.Movimientos[1].Responsable,'Juan');
assert.equal(account.Movimientos[1].Pago,103.2);
assert.equal(account.Movimientos[3].Cargo,12.34);
assert.deepEqual(account.Deudas.map(row=>row['Saldo pendiente']),[8.99,0.1]);
assert.equal(account.Deudas[0].Vencimiento,'2025-12-17');
assert.equal(account.Deudas[0].Pagado,3.35);
assert.deepEqual(account.Aplicaciones.map(row=>[row['Operación de pago'],row['Operación de compra'],row['Importe aplicado']]),
  [[id(5),id(2),0.2],[id(4),id(1),100.05],[id(4),id(2),3.15]]);
const purchases=workbook('compras');
const order=n=>purchases.Compras.find(row=>row.Operación===id(n));
assert.equal(purchases.Productos.length,7);
assert.equal(order(1)['Saldo pendiente'],0);
assert.equal(order(2)['Saldo pendiente'],8.99);
assert.equal(order(2).Vencimiento,'2025-12-17');
assert.equal(order(2)['Salida de efectivo'],0);
assert.equal(order(6)['Salida de efectivo'],20);
assert.equal(order(6)['Saldo pendiente'],0);
assert.equal(order(7)['Salida de efectivo'],0);
assert.equal(order(7)['Saldo pendiente'],0);
assert.deepEqual(w,before);
console.log('OK · saldos por proveedor, aplicaciones parciales, centésimos exactos y Excel de cuentas y compras');
