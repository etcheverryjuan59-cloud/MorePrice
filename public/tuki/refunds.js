import {esc,periodOps,personLabel} from '../views.js';
import {scaled} from './supply-money.js';
import {units,decimal,cashText,shiftBody,shiftWarning} from './shift-ledger.js';
import {refundPDF} from './refund-pdf.js';

const qty=x=>scaled(x,3);
const quantity=x=>(String(x/1000n)+'.'+String(x%1000n).padStart(3,'0')).replace(/\.?0{1,3}$/,'');
const fmt=x=>quantity(x).replace('.',',');
const ref=id=>'#'+id.slice(-8).toUpperCase();
const stamp=at=>new Date(at).toLocaleString('es-UY',{timeZone:'America/Montevideo',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const label=kind=>kind==='VOID'?'Anulación':'Devolución';
const storage=s=>'tuki:refund:'+s.w.event.id+':'+s.w.userId;
const history=(w,sale)=>w.operations.filter(o=>o.refund?.saleId===sale.saleId);
const pdfButton=id=>`<button class="btn" data-refund-pdf="${esc(id)}">Comprobante PDF</button>`;
const row=(name,text)=>`<div class="shift-row"><span>${name}</span><strong>${text}</strong></div>`;
const accountFor=sale=>sale.payments.length===1&&sale.payments[0].method==='CASH'&&sale.payments[0].accountId;

// Mantener la precisión del ticket, incluso si luego cambió el precio del catálogo.
export function remaining(sale,prior){
  const used=new Map();
  for(const op of prior)for(const i of op.refund.items){
    const prev=used.get(i.productId)||{count:0n,paid:0n};
    prev.count+=qty(i.quantity);prev.paid+=units(i.amount);
    used.set(i.productId,prev);
  }
  return sale.items.map(i=>{
    const {count,paid}=used.get(i.id)||{count:0n,paid:0n};
    const available=qty(i.quantity)-count;
    const refundFor=q=>(q===available?units(i.amount):((q+count)*units(i.price)+500n)/1000n)-paid;
    return {...i,available,refundFor};
  }).filter(i=>i.available>0n);
}
function action(s,sale,prior){
  if(s.w.cashier)return '';
  if(!accountFor(sale)||sale.currency!=='UYU')return '<small>Solo ventas en efectivo en UYU.</small>';
  if(prior.length&&!remaining(sale,prior).length)return '<b class="refund-done">Sin saldo por devolver</b>';
  if(!s.canSupply||s.stale||localStorage.getItem(storage(s)))return '';
  return `<button class="btn refund-start" data-refund="${sale.saleId}">Devolver o anular</button>`;
}
function receipt(op){
  const r=op.refund;
  return `<div class="refund-slip">
    <b>${label(r.kind)} · ${cashText(r.amount)}</b>
    <small>${stamp(op.at)} · ${esc(personLabel(op.operator,op.operatorId))} · ${ref(op.id)}</small>
    <p>${esc(r.reason)}</p>
    ${r.items.map(i=>`<div>${fmt(qty(i.quantity))} × ${esc(i.name)} · ${cashText(i.amount)}
      <small>${i.restock?'Vuelve al stock':'Sin reposición'}</small></div>`).join('')}
    ${pdfButton(op.id)}</div>`;
}
export function refundDetail(s,op){
  if(s.w.cashier)return '';
  if(op.refund)return `<p>Ticket ${ref(op.refund.saleId)}</p>${receipt(op)}<button class="btn" data-op="${op.refund.originalId}">Ver venta original</button>`;
  if(!op.saleId||!s.w.drinks?.shifts)return '';
  const prior=history(s.w,op);
  return `<section class="refund-detail">${action(s,op,prior)}${prior.map(receipt).join('')}</section>`;
}
export function salesView(s){
  const {cashier,userId}=s.w;
  const ops=periodOps(s);
  const sales=ops.filter(o=>o.saleId&&o.currency==='UYU'&&(!cashier||o.operatorId===userId));
  const returns=cashier?[]:ops.filter(o=>o.refund);
  const gross=sales.reduce((sum,o)=>sum+units(o.total),0n);
  const refunded=returns.reduce((sum,o)=>sum+units(o.refund.amount),0n);
  const bySale=new Map();
  if(!cashier)for(const o of s.w.operations)if(o.refund){
    const id=o.refund.saleId;
    if(!bySale.has(id))bySale.set(id,[]);
    bySale.get(id).push(o);
  }
  const pending=!cashier&&localStorage.getItem(storage(s));
  const cards=sales.map(o=>{
    const prior=bySale.get(o.saleId)||[];
    const amount=prior.reduce((n,r)=>n+units(r.refund.amount),0n);
    const status=!prior.length?'':prior[0].refund.full?(prior.every(r=>r.refund.kind==='VOID')?'Anulada':'Reintegrada'):'Corrección parcial';
    return `<article class="refund-sale" data-search="${esc(o.saleId+' '+o.id)}">
      <div class="shift-row"><b>Ticket ${ref(o.saleId)}</b><strong>${cashText(o.total)}</strong></div>
      <small>${stamp(o.at)}${cashier?'':' · '+esc(s.w.drinks?.live?[o.customer,personLabel(o.operator,o.operatorId)].filter(Boolean).join(' · '):o.customer||o.operator)}</small>
      <p>${o.items.map(i=>fmt(qty(i.quantity))+' × '+esc(i.name)).join(' · ')}</p>
      ${prior.length?`<div class="refund-caption">${status} · Neto ${cashText(units(o.total)-amount)}</div>`:''}
      <div class="shift-actions"><button class="btn" data-op="${o.id}">Ver detalle</button>${action(s,o,prior)}</div></article>`;
  });
  const ownSummary=`<section class="cash-banner"><small>Mis ventas brutas · ${s.period==='hoy'?'Hoy':'Todo el período'}</small>
    <strong>${cashText(gross)}</strong>
    <span>${sales.length} ${sales.length===1?'ticket':'tickets'} · Sin descontar reintegros</span></section>`;
  return `<div class="cash-desk refund-list">
    ${cashier?ownSummary:`<section class="cash-banner"><small>Ventas netas · ${s.period==='hoy'?'Hoy':'Todo el evento'}</small>
      <strong>${cashText(gross-refunded)}</strong>
      ${row('Ventas brutas · '+sales.length,cashText(gross))}
      ${row('Reintegros · '+returns.length,cashText(refunded))}</section>`}
    ${pending&&s.canSupply?'<button class="primary" data-refund="retry">Recuperar reintegro</button>':''}
    ${s.canSupply?shiftWarning(s,s.w.accounts[0]?.id):''}
    <div class="cash-toolbar"><button class="btn" data-reload>Actualizar</button>
      ${cashier?'':`<button class="btn" data-export ${s.stale||!sales.length&&!returns.length?'disabled':''}>Exportar Excel</button>`}</div>
    ${returns.length?`<details class="panel cash-history-refunds"><summary>Reintegros del período (${returns.length})</summary>
      ${returns.map(o=>`<div class="refund-past"><button class="linkbtn" data-op="${o.id}">${label(o.refund.kind)} · ${ref(o.refund.saleId)}<small>${stamp(o.at)} · ${cashText(o.refund.amount)}</small></button>${pdfButton(o.id)}</div>`).join('')}</details>`:''}
    <section class="panel"><h2>Tickets de venta</h2>
      <input type="search" id="refund-search" placeholder="${cashier?'Ticket o producto':'Ticket, producto o cliente'}" aria-label="Buscar ventas">
      ${cards.join('')}<p id="refund-empty" ${cards.length?'hidden':''}>No hay ventas para esta búsqueda o período.</p>
    </section></div>`;
}

export function filterSales(value){
  const normalize=x=>x.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  const term=normalize(value.trim());
  let found=false;
  for(const card of document.querySelectorAll('.refund-sale')){
    card.hidden=!normalize(card.dataset.search+' '+card.textContent).includes(term);
    if(!card.hidden)found=true;
  }
  document.querySelector('#refund-empty').hidden=found;
}

export function handleRefund({s,detail,api,reload},control){
  if(s.w.cashier||!s.w.drinks?.shifts)return;
  const dialog=document.querySelector('#detail'),find=sel=>dialog.querySelector(sel);
  const show=(title,body)=>{
    detail(`<div id="inbound" class="cash-dialog refund-dialog"><h2>${title}</h2>${body}</div>`);
    dialog.scrollTop=0;
  };
  if(control.dataset.refundPdf){
    const op=s.w.operations.find(o=>o.id===control.dataset.refundPdf&&o.refund);
    if(op)refundPDF(s.w,s.w.drinks?.live?{...op,operator:personLabel(op.operator,op.operatorId)}:op).save('Tuki-'+(op.refund.kind==='VOID'?'Anulacion':'Devolucion')+'-'+op.id+'.pdf');
    return;
  }
  if(!s.canSupply||s.stale)throw Error('Actualizá Ventas para continuar.');
  const key=storage(s),pending=JSON.parse(localStorage.getItem(key)||'null');
  const sale=s.w.operations.find(o=>o.saleId===(pending?.saleId||control.dataset.refund));
  if(!sale)throw Error('No se encontró la venta. Actualizá el listado.');
  const prior=history(s.w,sale),accountId=accountFor(sale);
  const account=s.w.accounts.find(a=>a.id===accountId);
  const lines=remaining(sale,prior).map(i=>({...i,raw:'',restock:true}));
  const title=`<p>Ticket ${ref(sale.saleId)} · ${stamp(sale.at)}<br>${esc(sale.customer||sale.operator)} · ${cashText(sale.total)}</p>`;
  let kind='RETURN',reason='';
  function edit(){
    const warning=shiftWarning(s,accountId);
    if(!account||warning||!lines.length){
      show('Devolver o anular',title+(warning||'La venta no tiene saldo disponible.'));return;
    }
    show('Devolver o anular',title+`
      <label>Tipo de operación<select id="refund-kind"><option value="RETURN">Devolución</option>
        <option value="VOID" ${kind==='VOID'?'selected':''}>Anulación</option></select></label>
      <small id="refund-guide"></small>
      <div class="refund-all"><b>Artículos</b><button class="btn" id="refund-all">Elegir todo</button></div>
      ${lines.map((i,index)=>`<div class="buy-line" data-refund-line="${i.id}">
        <b>${esc(i.name)}</b><small>Disponibles para corregir<strong> · ${fmt(i.available)}</strong> a ${cashText(i.price)} c/u</small>
        <div class="refund-qty">
          <button class="btn" data-step="-1" aria-label="Quitar uno">−</button>
          <input inputmode="decimal" aria-label="Cantidad de ${esc(i.name)}" placeholder="0" data-refund-qty="${index}" value="${esc(i.raw)}">
          <button class="btn" data-step="1" aria-label="Agregar uno">+</button>
        </div>
        <label class="refund-restock"><input type="checkbox" ${i.restock?'checked':''}> Volver a stock vendible</label>
        <small class="refund-subtotal"></small>
      </div>`).join('')}
      <label>Motivo obligatorio<textarea id="refund-reason" rows="2" maxlength="500" placeholder="Ej. producto equivocado">${esc(reason)}</textarea></label>
      <div id="refund-impact" class="supply-impact" aria-live="polite"></div>
      <p class="supply-error" role="alert"></p>
      <button class="primary" id="refund-review">Revisar reintegro</button>`);
    const fields=Array.from(dialog.querySelectorAll('[data-refund-qty]'));
    const reviewButton=find('#refund-review');
    function selected(i){
      const value=i.raw.trim().replace(',','.');
      return !value?0n:/^\d{1,15}(?:\.\d{1,3})?$/.test(value)?qty(value):null;
    }
    function update(){
      kind=find('#refund-kind').value;reason=find('#refund-reason').value;
      const cancel=kind==='VOID';
      find('#refund-guide').textContent=cancel?'Corregí un cobro por error. Las unidades anuladas vuelven al stock.':
        'Indicá lo recibido. Desmarcá la reposición para productos que ya no se pueden vender.';
      let total=0n,error='';
      const items=[];
      fields.forEach((field,index)=>{
        const i=lines[index],block=field.closest('.buy-line');
        i.raw=field.value;
        const check=block.querySelector('[type=checkbox]');
        i.restock=check.checked;
        const q=selected(i);
        check.parentElement.hidden=cancel||!q;
        const invalid=q===null||q>i.available;
        block.querySelector('[data-step="-1"]').disabled=!q;
        block.querySelector('[data-step="1"]').disabled=q!==null&&q>=i.available;
        field.setAttribute('aria-invalid',String(invalid));
        const amount=invalid||!q?0n:i.refundFor(q);
        block.querySelector('.refund-subtotal').textContent=invalid?'Revisá la cantidad.':q?cashText(amount)+(cancel||i.restock?' · Con reposición':' · Sin reposición'):'';
        if(invalid){error='Usá hasta tres decimales y respetá la cantidad disponible.';return;}
        if(!q)return;
        items.push({productId:i.id,quantity:quantity(q),restock:cancel||i.restock});
        total+=amount;
      });
      const after=units(account.balance)-total;
      if(after<0n)error='Efectivo insuficiente en esta caja.';
      find('#refund-impact').innerHTML=row('A reintegrar',cashText(total))+row('Caja después',cashText(after));
      find('.supply-error').textContent=error;
      reviewButton.disabled=!!error||!items.length||!reason.trim();
      return {kind,accountId,...shiftBody(s.w,accountId),items,amount:decimal(total),previousCount:prior.length,reason:reason.trim()};
    }
    find('#inbound').oninput=update;
    find('#inbound').onchange=update;
    find('#refund-all').onclick=()=>{fields.forEach((field,n)=>field.value=fmt(lines[n].available));update();};
    fields.forEach((field,index)=>{
      for(const b of field.parentElement.querySelectorAll('button'))b.onclick=()=>{
        const i=lines[index],next=(selected(i)||0n)+BigInt(b.dataset.step)*1000n;
        field.value=fmt(next<0n?0n:next>i.available?i.available:next);
        update();
      };
    });
    reviewButton.onclick=()=>{
      const body=update();
      if(!reviewButton.disabled)review({saleId:sale.saleId,body,key:crypto.randomUUID()},false);
    };
    update();
  }

  function review(record,retry){
    const {body}=record;
    const all=body.items.length===lines.length&&lines.every(i=>body.items.some(x=>x.productId===i.id&&qty(x.quantity)===i.available));
    const type=label(body.kind)+(retry?'':all?(prior.length?' del saldo':' total'):' parcial');
    show(retry?'Recuperar reintegro':'Revisá el reintegro',title+`
      <h3>${type}</h3>
      ${body.items.map(i=>`<p>${fmt(qty(i.quantity))} × ${esc(sale.items.find(x=>x.id===i.productId)?.name)}
        <small>${i.restock?'Vuelve al stock':'Sin reposición'}</small></p>`).join('')}
      <p>${esc(body.reason)}</p>
      <div class="supply-impact">${row('Reintegro en efectivo',cashText(body.amount))}
      ${retry?'':row('Caja después',cashText(units(account.balance)-units(body.amount)))}</div>
      <p>${retry?'Volvé a consultar con la misma clave. El reintegro se registra una sola vez.':
        'La salida se registra en el turno abierto. Los cierres anteriores se conservan.'}</p>
      <p class="supply-error" role="alert"></p>
      <div class="shift-actions">${retry?'':'<button class="btn" id="refund-back">Editar</button>'}
        <button class="primary" id="refund-confirm">${retry?'Recuperar reintegro':'Confirmar '+label(body.kind).toLowerCase()}</button></div>`);
    const send=find('#refund-confirm'),back=find('#refund-back'),close=find('#close-detail');
    const cancel=e=>e.preventDefault();
    if(back)back.onclick=edit;
    send.onclick=async()=>{
      if(send.disabled)return;
      try{
        const saved=localStorage.getItem(key);
        if(saved&&JSON.parse(saved).key!==record.key){
          show('Hay otro reintegro pendiente','Actualizá Ventas para recuperarlo primero.');return;
        }
        localStorage.setItem(key,JSON.stringify(record));
      }catch{find('.supply-error').textContent='Habilitá el almacenamiento del navegador antes de confirmar.';return;}
      send.disabled=close.disabled=true;
      if(back)back.disabled=true;
      dialog.addEventListener('cancel',cancel);
      let confirmed=false;
      try{
        const result=await api('/events/'+s.w.event.id+'/sales/'+record.saleId+'/refunds','POST',body,record.key);
        if(!result.operationId)throw Error('Falta confirmación');
        confirmed=true;
        localStorage.removeItem(key);
        await reload();
        const op=s.w?.operations.find(o=>o.id===result.operationId);
        show(label(body.kind)+' registrada',op?.refund?receipt(op):'<p>Actualizá Ventas para descargar el comprobante.</p>');
      }catch(e){
        if(confirmed)show('Reintegro registrado','Actualizá Ventas para ver el comprobante.');
        else if([400,403,404,409,422].includes(e.status)){
          localStorage.removeItem(key);
          await reload();
          show('Revisá la operación',`<p role="alert">${esc(e.message)}</p>`);
        }else{
          await reload();
          if(s.w)review(record,true);
        }
      }finally{
        close.disabled=false;
        dialog.removeEventListener('cancel',cancel);
      }
    };
  }
  if(pending)review(pending,true);
  else edit();
}
