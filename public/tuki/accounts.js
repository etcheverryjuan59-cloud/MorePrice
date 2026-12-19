import {date,esc,href,money} from '../views.js';
import {amount,scaled,simple} from './supply-money.js';
import {shiftBody,shiftWarning} from './shift-ledger.js';
import {accountList,supplierStatement} from './payables.js';

const reference=id=>'#'+id.slice(-8).toUpperCase();
const uy=value=>amount(scaled(value));
export const changeRow=(name,before,after)=>`<div class="balance-change"><span>${esc(name)}</span>
  <div><span>${before}</span><span>→</span><b>${after}</b></div></div>`;
const method=value=>value==='CASH'?'Efectivo':'Transferencia externa';
const keyFor=s=>'tuki:supplier-payment:'+s.w.event.id+':'+s.w.userId;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
const late=p=>p.dueDate&&p.dueDate<today();
export function dueLabel(due){
  if(!due)return 'Sin vencimiento';
  const when=due<today()?'Venció':due===today()?'Vence hoy':'Vence';
  return when+' '+esc(due.split('-').reverse().join('/'));
}
export const accountLink=(s,id)=>href(s,'cuentas')+'&cuenta='+encodeURIComponent(id);
const pay=(id,credit='',label='Registrar pago')=>`<button class="primary" data-settle="${esc(id)}" data-credit="${esc(credit)}">${label}</button>`;
const detailButton=(o,label)=>`<button class="linkbtn" data-op="${esc(o.id)}">${label}</button>`;
const overdue=ledger=>ledger.debts.reduce((sum,d)=>late(d.operation.purchase)?sum+scaled(d.pending):sum,0n);
const status=ledger=>overdue(ledger)>0n?`<small class="late">Vencido · ${amount(overdue(ledger))}</small>`:
  ledger.debts.length?`<small>${ledger.debts.length} ${ledger.debts.length===1?'compra pendiente':'compras pendientes'}</small>`:'<small>Al día</small>';
const summary=(caption,value,note)=>`<section class="balance-card"><span>${caption}</span><strong>${value}</strong><small>${note}</small></section>`;

export function accountsView(s){
  if(!s.w.drinks)return '';
  const ledgers=accountList({w:s.w});
  const current=ledgers.find(row=>row.id===s.supplierId);
  if(!current)s.supplierId='';
  const recovery=s.canSupply&&localStorage.getItem(keyFor(s))?
    `<div class="payment-recovery">Un pago quedó sin respuesta. ${pay('','','Recuperar pago')}</div>`:'';
  const tools=`<div class="inbound-actions">${current?'<a href="'+esc(href(s,'cuentas'))+'" class="btn">‹ Proveedores</a>':
    s.canSupply?'<button class="primary" data-buy="">+ Nueva compra</button>':''}
    <button class="btn" data-export ${s.stale?'disabled':''}>Exportar Excel</button></div>`;
  if(!current){
    const total=ledgers.reduce((sum,row)=>sum+scaled(row.balance),0n);
    const past=ledgers.reduce((sum,row)=>sum+overdue(row),0n);
    const open=ledgers.filter(row=>row.debts.length).length;
    ledgers.sort((a,b)=>Number(scaled(b.balance)-scaled(a.balance))||a.name.localeCompare(b.name,'es'));
    return `<div class="purchases payables">${recovery}${tools}
      ${summary('Total por pagar',amount(total),(open===1?'1 proveedor':open+' proveedores')+' con saldo'+(past?' · Vencido '+amount(past):''))}
      <h2>Cuentas por proveedor</h2>
      ${ledgers.map(row=>`<a class="panel buy-recent" data-ledger="${esc(row.id)}" href="${esc(accountLink(s,row.id))}">
        <span><strong>${esc(row.name)}</strong>${status(row)}</span><span>${uy(row.balance)}<small>Ver cuenta ›</small></span></a>`).join('')}
    </div>`;
  }
  const {id,name,debts,entries,balance,charged,paid}=current;
  const writable=s.canSupply&&s.w.drinks.suppliers.some(v=>v.supplierId===id);
  return `<div class="purchases payables">${recovery}${tools}
    <h2 class="supplier-name">${esc(name)}</h2>
    ${summary('Saldo por pagar',uy(balance),'Compras a crédito '+uy(charged)+' · Pagos '+uy(paid))}
    <div class="inbound-actions">${writable?`<button class="btn" data-buy="${esc(id)}">+ Nueva compra</button>
      ${debts.length?pay(id):''}`:''}</div>
    <h2>Compras pendientes</h2>
    ${debts.map(({operation:o,paid,pending})=>`<section class="panel credit-line" data-debt="${o.id}">
      <div><strong>${date(o.at)} · ${reference(o.id)}</strong><b>${uy(pending)}</b></div>
      <small class="${late(o.purchase)?'late':''}">${dueLabel(o.purchase.dueDate)}</small>
      <small>Importe ${uy(o.purchase.total)} · Pagado ${uy(paid)}</small>
      <div>${detailButton(o,'Ver compra')}${writable?pay(id,o.id,'Pagar compra'):''}</div></section>`).join('')||
      '<p class="panel">La cuenta está al día.</p>'}
    <h2>Movimientos de la cuenta</h2>
    ${entries.map(({operation:o,charge,payment,balance})=>`<button class="panel buy-recent" data-op="${o.id}">
      <span><strong>${o.purchase?'Compra a crédito':'Pago · '+method(o.supplierPayment.payment)}</strong>
        <small>${date(o.at)} · ${reference(o.id)}</small></span>
      <span><strong class="${o.purchase?'':'paid-amount'}">${o.purchase?'+ '+uy(charge):'− '+uy(payment)}</strong><small>Saldo ${uy(balance)}</small></span>
    </button>`).join('')||'<p>Todavía no hay movimientos a crédito.</p>'}
  </div>`;
}

export function accountDetails(s,o){
  if(!s.w.drinks)return '';
  const payment=o.supplierPayment,credit=o.purchase?.payment==='CREDIT';
  if(!payment&&!credit)return '';
  const {supplierId,supplierName}=payment||o.purchase;
  const ledger=supplierStatement(s.w,supplierId);
  const debt=ledger.debts.find(d=>d.operation.id===o.id);
  const info=payment?`<strong>Pago · ${uy(payment.amount)}</strong>
    <span>${method(payment.payment)} · Sin cambio de stock</span>
    ${changeRow('Deuda del proveedor',uy(payment.balanceBefore),uy(payment.balanceAfter))}
    ${payment.allocations.map(a=>detailButton({id:a.purchaseId},'Compra '+reference(a.purchaseId)+' · '+uy(a.amount))).join('')}`:
    `<strong>${debt?'Pendiente '+uy(debt.pending):'Compra saldada'}</strong>
      ${debt?'<span>'+dueLabel(o.purchase.dueDate)+' · Pagado '+uy(debt.paid)+'</span>':''}
      ${debt&&s.canSupply?pay(supplierId,o.id,'Pagar compra'):''}`;
  return `<div id="account-detail" class="supply-impact"><span>${esc(supplierName)} · ${reference(o.id)}</span>
    ${info}<a class="btn" href="${esc(accountLink(s,supplierId))}">Ver cuenta corriente</a></div>`;
}

// El pago es una operación independiente de la recepción. Recuperar un intento
// siempre reutiliza su importe, su destino y la clave que conoce el servidor.
export function openPayment({s,api,detail,reload},supplierId,purchaseId=''){
  if(!s.canSupply||s.stale)throw Error('Actualizá el evento para registrar pagos.');
  const key=keyFor(s);
  const pending=JSON.parse(localStorage.getItem(key)||'null');
  if(pending){supplierId=pending.body.supplierId;purchaseId=pending.body.purchaseId||'';}
  const supplier=accountList({w:s.w,supplierId}).find(v=>v.id===supplierId);
  if(!supplier)throw Error('No se encontró la cuenta del proveedor.');
  const accounts=s.w.accounts.filter(a=>a.currency==='UYU');
  const debt=supplier.debts.find(d=>d.operation.id===purchaseId);
  const limit=purchaseId?debt?.pending:supplier.balance;
  const dialog=document.getElementById('detail');
  const find=selector=>dialog.querySelector(selector);
  const show=(title,content)=>{
    detail(`<div id="inbound" class="settlement"><h2>${title}</h2><p>${esc(supplier.name)}</p>${content}</div>`);
    dialog.scrollTop=0;
  };
  const accountButton=`<a class="btn" href="${esc(accountLink(s,supplierId))}">Ver cuenta</a>`;
  const target=purchaseId?'Compra '+reference(purchaseId):'Cuenta general · Primero las compras más antiguas';
  let input='',payment='',accountId=accounts[0]?.id;
  function edit(){
    if(!limit||scaled(limit)<=0n)return show('Sin saldo pendiente',accountButton);
    show('Registrar pago',`
      <div class="supply-impact"><span>${target}</span><strong>Por pagar ${uy(limit)}</strong></div>
      <label>Importe en UYU<input id="debt-amount" inputmode="decimal" autocomplete="off" value="${esc(input)}" placeholder="0,00"></label>
      <button class="btn" id="settle-full">Usar saldo completo</button>
      <label>Medio de pago<select id="debt-method">
        <option value="">Elegí cómo pagaste</option><option value="CASH">Efectivo</option>
        <option value="TRANSFER">Transferencia externa</option></select></label>
      <label id="debt-box">Caja<select id="debt-account">${accounts.map(a=>`<option value="${a.id}">${esc(a.name)} · ${money(a.balance)}</option>`).join('')}</select></label>
      <p id="debt-error" class="supply-error" role="alert"></p>
      <p id="debt-hint"></p>
      <div id="debt-shift"></div>
      <button class="primary" id="debt-review">Revisar pago</button>`);
    const field=find('#debt-amount'),how=find('#debt-method'),box=find('#debt-account'),review=find('#debt-review');
    how.value=payment;box.value=accountId||'';
    const update=()=>{
      input=field.value;payment=how.value;accountId=box.value;
      const valid=simple(input,2),cents=valid?scaled(valid):0n;
      const cash=payment==='CASH',account=accounts.find(a=>a.id===accountId);
      find('#debt-box').hidden=!cash;
      const error=input&&!valid?'Ingresá un importe positivo con hasta dos decimales.':
        cents>scaled(limit)?'El importe supera el saldo pendiente.':
        cash&&(!account||scaled(account.balance,4)<cents*100n)?'No hay suficiente efectivo en la caja elegida.':'';
      find('#debt-error').textContent=error;
      find('#debt-hint').textContent=payment==='TRANSFER'?'Registrá una transferencia que ya realizaste. Tuki no envía dinero.':'El pago no cambia el stock.';
      const warning=cash?shiftWarning(s,accountId):'';
      find('#debt-shift').innerHTML=warning;
      review.disabled=!!warning||!valid||!payment||!!error;
    };
    field.oninput=how.onchange=box.onchange=update;
    find('#settle-full').onclick=()=>{field.value=limit.replace('.',',');update()};
    review.onclick=()=>{
      update();
      if(review.disabled)return;
      const body={supplierId,payment,amount:simple(input,2),...(purchaseId?{purchaseId}:{}),...(payment==='CASH'?{accountId,...shiftBody(s.w,accountId)}:{})};
      confirm({key:crypto.randomUUID(),body},false);
    };
    update();
  }
  function confirm(record,retry){
    const {body}=record;
    const cash=body.payment==='CASH',box=accounts.find(a=>a.id===body.accountId);
    const cents=scaled(body.amount);
    show(retry?'Recuperar pago':'Revisá el pago',`<strong>${target}</strong>
      <div class="supply-impact">
        <strong>${method(body.payment)} · ${amount(cents)}</strong>
        ${retry?'Consultá este intento con su referencia original para evitar un pago duplicado.':
          changeRow('Deuda del proveedor',uy(supplier.balance),amount(scaled(supplier.balance)-cents))}
        ${cash&&box&&!retry?changeRow(box.name,money(box.balance),money(Number(box.balance)-Number(body.amount))):
          cash?'Egreso de caja':'Sin salida de efectivo'}
        <small>Las existencias quedan iguales.</small>
      </div>
      <div class="inbound-actions">${retry?'':'<button class="btn" id="edit-payment">Volver</button>'}
      <button class="primary" id="post-payment">${retry?'Recuperar confirmación':'Confirmar pago'}</button></div>`);
    if(!retry)find('#edit-payment').onclick=edit;
    const btn=find('#post-payment');
    btn.onclick=async()=>{
      if(btn.disabled)return;
      const last=JSON.parse(localStorage.getItem(key)||'null');
      if(last&&last.key!==record.key){show('Hay otro pago pendiente','<p>Recargá la cuenta para recuperarlo antes de continuar.</p>'+accountButton);return;}
      btn.disabled=true;btn.textContent='Guardando…';
      if(!retry)find('#edit-payment').disabled=true;
      const close=find('#close-detail'),prevent=e=>e.preventDefault();
      close.disabled=true;dialog.addEventListener('cancel',prevent);
      let result;
      try{
        localStorage.setItem(key,JSON.stringify(record));
        result=await api('/events/'+s.w.event.id+'/supplier-payments','POST',body,record.key);
        localStorage.removeItem(key);
        await reload();
        const entry=s.w?.operations.find(o=>o.id===result.operationId);
        const balance=entry?.cash[0];
        show('Pago registrado',`<div class="supply-impact"><strong>${method(result.payment)} · ${uy(result.amount)}</strong>
          ${changeRow('Deuda del proveedor',uy(result.balanceBefore),uy(result.balanceAfter))}
          ${balance?'<span>Saldo de caja tras el pago '+money(balance.after)+'</span>':''}</div>
          ${result.allocations.map(a=>`<p>Compra ${reference(a.purchaseId)} · ${uy(a.amount)}</p>`).join('')}
          <div class="inbound-actions">${entry?detailButton(entry,'Ver detalle'):''}${accountButton}</div>`);
      }catch(e){
        if(result){show('Pago registrado','<p>Actualizá la cuenta para ver el nuevo saldo.</p>'+accountButton);return;}
        if([400,403,404,409,413,422].includes(e.status)){
          localStorage.removeItem(key);
          await reload();
          show('Pago rechazado','<p role="alert">'+esc(e.message)+'</p>'+accountButton);
        }else if(!localStorage.getItem(key)){
          show('No se envió el pago','<p>Revisá el almacenamiento del navegador antes de volver a intentar.</p>');
        }else confirm(record,true);
      }finally{
        close.disabled=false;dialog.removeEventListener('cancel',prevent);
      }
    };
  }
  if(pending)confirm(pending,true);else edit();
}
