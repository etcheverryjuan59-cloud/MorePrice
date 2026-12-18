export function accountList({w,supplierId}){
  const names=new Map((w.drinks?.suppliers??[]).map(v=>[v.supplierId,v.name]));
  // Un proveedor inactivo puede tener deudas o pagos en el historial.
  for(const op of w.operations){
    if(op.status&&op.status!=='CONFIRMED')continue;
    const row=op.purchase?.payment==='CREDIT'?op.purchase:op.supplierPayment;
    if(row&&!names.has(row.supplierId))names.set(row.supplierId,row.supplierName);
  }
  return [...names].filter(([id])=>!supplierId||id===supplierId)
    .sort((a,b)=>a[1].localeCompare(b[1],'es'))
    .map(([id,name])=>({id,name,...supplierStatement(w,id)}));
}

// Los importes de las compras y de sus pagos ya vienen redondeados a centésimos.
function cents(value){
  const text=String(value);
  if(!/^\d+(?:\.\d{1,2}0*)?$/.test(text))throw new Error('Importe de cuenta corriente inválido');
  const [whole,fraction='']=text.split('.');
  return BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2));
}

function amount(value){
  const digits=(value<0n?-value:value).toString().padStart(3,'0');
  return (value<0n?'-':'')+digits.slice(0,-2)+'.'+digits.slice(-2);
}

// Un pago puede cubrir varias compras. Los saldos individuales corresponden a
// las aplicaciones registradas, aunque el vencimiento difiera del orden de alta.
export function supplierStatement(w,supplierId){
  const operations=w.operations.filter(o=>
    (!o.status||o.status==='CONFIRMED')&&(
      (o.purchase?.payment==='CREDIT'&&o.purchase.supplierId===supplierId)||
      (o.type==='SUPPLIER_PAYMENT'&&o.supplierPayment?.supplierId===supplierId)
    )
  ).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
  const applied=new Map();
  let charged=0n,paid=0n;
  const entries=operations.map(operation=>{
    const settlement=operation.supplierPayment;
    const charge=settlement?0n:cents(operation.purchase.total);
    const payment=settlement?cents(settlement.amount):0n;
    charged+=charge;
    paid+=payment;
    for(const {purchaseId,amount} of settlement?.allocations??[]){
      applied.set(purchaseId,(applied.get(purchaseId)??0n)+cents(amount));
    }
    return {operation,charge:amount(charge),payment:amount(payment),balance:amount(charged-paid)};
  });
  const debts=[];
  for(const operation of operations){
    if(!operation.purchase)continue;
    const settled=applied.get(operation.id)??0n;
    const pending=cents(operation.purchase.total)-settled;
    if(pending>0n)debts.push({operation,paid:amount(settled),pending:amount(pending)});
  }
  return {balance:amount(charged-paid),charged:amount(charged),paid:amount(paid),debts,entries:entries.reverse()};
}
