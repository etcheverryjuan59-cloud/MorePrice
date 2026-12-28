import {esc,ledger} from '../views.js';
import {shifts,shiftReport,shiftOperator,units,decimal,cashText} from './shift-ledger.js';
import {shiftPDF} from './shift-pdf.js';

const faces=[2000,1000,500,200,100,50,20,10,5,2,1];
const stamp=value=>new Date(value).toLocaleString('es-UY',{timeZone:'America/Montevideo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const ref=id=>'#'+id.slice(-8).toUpperCase();
const storage=(s,a)=>'tuki:shift:'+s.w.event.id+':'+a.id+':'+s.w.userId;
const account=s=>s.w.accounts.find(a=>a.id===s.cashAccount)||s.w.accounts.find(a=>a.currency==='UYU');
const signed=x=>units(x)>0n?'+ '+cashText(x):cashText(x);
const difference=x=>units(x)===0n?'Sin diferencia':(units(x)>0n?'Sobrante ':'Faltante ')+cashText(units(x)>0n?units(x):-units(x));
const button=(action,label,cls='btn')=>`<button class="${cls}" data-shift="${action}">${label}</button>`;
const pdfButton=id=>`<button class="btn" data-shift-pdf="${id}">Descargar PDF</button>`;
const row=(name,amount)=>`<div class="shift-row"><span>${name}</span><strong>${amount}</strong></div>`;
const info=r=>`<div class="shift-summary">
  ${row('Fondo inicial',cashText(r.opening))}
  ${row('Ventas en efectivo',cashText(r.sales))}
  ${units(r.refunds)?row('Reintegros',cashText(-units(r.refunds))):''}
  ${row('Otros ingresos',cashText(r.income))}
  ${row('Compras en efectivo',cashText(-units(r.purchases)))}
  ${row('Pagos a proveedores',cashText(-units(r.supplierPayments)))}
  ${row('Retiros',cashText(-units(r.withdrawals)))}
  ${units(r.other)!==0n?row('Otros movimientos',signed(r.other)):''}
  ${row('Efectivo esperado',cashText(r.expected))}
  ${r.closedAt?row('Efectivo contado',cashText(r.counted))+row('Diferencia',difference(r.difference)):''}
</div>`;
function items(report){
  return `<h3>Movimientos del turno · ${report.movements.length}</h3>
  ${report.movements.slice().reverse().map(m=>`<button type="button" class="shift-entry" data-op="${m.id}">
    <span>${esc(m.reason)}<small>${stamp(m.at)} · ${esc(m.operator)}</small></span>
    <span><b class="${units(m.delta)<0n?'cash-out':'cash-in'}">${signed(m.delta)}</b>
    <small>Saldo ${cashText(m.balance)}</small></span></button>`).join('')||'<small>Los cobros y pagos en efectivo aparecerán acá.</small>'}`;
}
export function cashView(s){
  const a=account(s);
  if(!a)return '<p>No hay una caja activa en UYU.</p>';
  const toolbar=`<div class="cash-toolbar">${s.w.accounts.length>1?`<select aria-label="Caja" id="shift-account">${s.w.accounts.map(x=>`<option value="${x.id}" ${x.id===a.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`:`<b>${esc(a.name)}</b>`}
      <button class="btn" data-reload>Actualizar</button></div>`;
  const cashier=s.w.cashier;
  if(cashier&&a.busy)return `<div class="cash-desk">${toolbar}
    <section class="cash-banner"><span class="cash-status">Caja ocupada</span>
      <span>Cuando se libere, actualizá para abrir tu turno.</span></section></div>`;
  const list=shifts(s.w,a.id),active=list.find(t=>!t.close),past=list.filter(t=>t.close);
  const report=active?shiftReport(s.w,active):null;
  const pending=localStorage.getItem(storage(s,a));
  const enabled=s.canShift&&!s.stale;
  const manual=!cashier&&s.canSupply?button('IN','+ Ingreso')+button('OUT','− Retiro'):'';
  const intro=!s.canShift?'Solo lectura':s.canSupply?'Abrí un turno para cobrar o pagar en efectivo.':'Abrí tu turno para cobrar en efectivo.';
  const actions=(!enabled?'':pending?button('RETRY','Recuperar operación','primary'):!report?button('OPEN','Abrir turno','primary'):
    active.open.mine?manual+button('CLOSE','Arqueo y cierre','primary'):'<p>Este turno lo opera otro cajero. Cuando cierre, actualizá para abrir el tuyo.</p>');
  return `<div class="cash-desk">${toolbar}
    <section class="cash-banner">
      <span class="cash-status">${report?'Turno abierto':'Turno cerrado'}</span>
      ${cashier&&!report?'':`<small>${report?'Efectivo esperado':'Saldo en caja'}</small>
      <strong>${cashText(a.balance)}</strong>`}
      <span>${report?esc(report.openedBy)+' · Desde '+stamp(report.openedAt):intro}</span>
    </section>
    <div class="shift-actions">${actions}</div>
    ${report?`<section class="panel"><h2>Resumen del turno</h2>${info(report)}</section>
      <section class="panel">${items(report)}</section>`:''}
    ${cashier&&!past.length?'':`<section class="panel past-shifts">
      <h2>${cashier?'Mi último cierre':'Cierres anteriores'}</h2>
      ${past.map(({open,close})=>`<div class="past-shift">
        <div><strong>${stamp(close.at)}</strong><small>${esc(shiftOperator(s.w,close))} · Turno ${ref(open.id)}</small></div>
        <div><b>${cashText(close.shift.after)}</b><small>${difference(close.shift.difference)}</small></div>
        <div><button class="btn" data-shift-details="${open.id}">Ver cierre</button>${pdfButton(open.id)}</div>
      </div>`).join('')||'<p>Acá vas a poder consultar y descargar cada cierre.</p>'}
    </section>`}
    ${cashier?'':`<details class="cash-history"><summary>Ver todos los movimientos de caja</summary>${ledger({...s,filter:'saldo',period:'evento'})}</details>`}
  </div>`;
}
const labels={OPEN:'Abrir turno',IN:'Registrar ingreso',OUT:'Registrar retiro',CLOSE:'Arqueo y cierre'};
const names={OPEN:'Fondo inicial',IN:'Importe del ingreso',OUT:'Importe del retiro',CLOSE:'Efectivo contado'};
const confirmations={OPEN:'Confirmar apertura',IN:'Confirmar ingreso',OUT:'Confirmar retiro',CLOSE:'Confirmar cierre'};
const success={OPEN:'Turno abierto',IN:'Ingreso registrado',OUT:'Retiro registrado',CLOSE:'Turno cerrado'};
const validAmount=raw=>{
  const digits=raw.trim().replace(',','.');
  return /^\d{1,14}(?:\.\d{1,4})?$/.test(digits)?units(digits):null;
};
const inputValue=x=>String(x).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').replace('.',',');
function closed(report){
  return `<p>${esc(report.account)} · ${ref(report.shiftId)}</p>
    <small>Abrió ${esc(report.openedBy)} · ${stamp(report.openedAt)}<br>Cerró ${esc(report.closedBy)} · ${stamp(report.closedAt)}</small>
    ${info(report)}${report.reason?'<p>'+esc(report.reason)+'</p>':''}
    <div class="shift-actions">${pdfButton(report.shiftId)}</div>${items(report)}`;
}
export async function handleShift({s,detail,api,reload},control){
  if(!s.w?.drinks?.shifts)return;
  const a=account(s),all=shifts(s.w,a.id),active=all.find(t=>!t.close);
  const cashier=s.w.cashier;
  if(cashier&&a.busy)throw Error('Caja ocupada. Actualizá antes de continuar.');
  const dialog=document.querySelector('#detail'),find=selector=>dialog.querySelector(selector);
  const show=(title,body)=>{
    detail(`<div id="inbound" class="cash-dialog"><h2>${title}</h2>${body}</div>`);
    dialog.scrollTop=0;
  };
  const id=control.dataset.shiftPdf||control.dataset.shiftDetails;
  if(id){
    const match=all.find(t=>t.open.id===id&&t.close);
    if(!match)return;
    const report=shiftReport(s.w,match);
    if(control.dataset.shiftPdf)shiftPDF(report).save('Tuki-Cierre-'+id+'.pdf');
    else show('Cierre de caja',closed(report));
    return;
  }
  if(!s.canShift||s.stale)throw Error('Actualizá la caja para continuar.');
  const key=storage(s,a);
  const pending=JSON.parse(localStorage.getItem(key)||'null');
  const action=pending?.body.action||control.dataset.shift;
  const opening=action==='OPEN',closing=action==='CLOSE',count=opening||closing;
  if(!count&&(cashier||!s.canSupply)){
    // Un movimiento manual pendiente de un rol anterior requiere consultar el historial.
    if(pending)localStorage.removeItem(key);
    throw Error('Solo administración puede hacer ingresos o retiros. Actualizá y revisá el historial de caja.');
  }
  const blind=opening&&cashier;
  const before=blind||pending?null:units(a.balance);
  const report=closing&&active?shiftReport(s.w,active):null;
  let amount=opening&&!blind?inputValue(a.balance):'',reason='',byNotes=false,notes={};
  function edit(){
    const noteFields=faces.map(v=>`<label>$ ${v.toLocaleString('es-UY')}<input inputmode="numeric" data-face="${v}" placeholder="0" value="${notes[v]??''}"></label>`).join('');
    show(labels[action],`<p>${esc(a.name)} · ${esc(shiftOperator(s.w,{operator:s.w.identity.name,operatorId:s.w.userId}))}</p>
      ${closing?`<details><summary>Revisar el turno · ${report.movements.length} movimientos</summary>${info(report)}</details>
      <label>Forma de arqueo<select id="shift-mode"><option value="total">Ingresar total contado</option><option value="notes" ${byNotes?'selected':''}>Contar billetes y monedas</option></select></label>
      <div class="cash-faces" ${byNotes?'':'hidden'}>${noteFields}</div>`:''}
      ${blind?'<p>Contá el efectivo que recibiste e indicá de dónde proviene. Si empezás sin efectivo, ingresá 0.</p>':
        opening?'<p>Ingresá el efectivo total con el que empezás. Si coincide con el saldo anterior se conserva sin sumarlo otra vez.</p>':''}
      <label id="shift-amount-label" ${byNotes?'hidden':''}>${names[action]} · UYU
        <input inputmode="decimal" id="shift-amount" placeholder="0,00" autocomplete="off" value="${esc(amount)}"></label>
      <div id="shift-impact" class="supply-impact" aria-live="polite"></div>
      <label><span id="shift-reason-label">Motivo</span><input id="shift-reason" maxlength="500" value="${esc(reason)}" placeholder="${blind?'Ej. fondo recibido de administración':count?'Explicá cualquier diferencia':'Ej. cambio para la barra'}"></label>
      <p role="alert" class="supply-error"></p><button class="primary" id="review-shift">Revisar ${closing?'cierre':opening?'apertura':'movimiento'}</button>`);
    const field=find('#shift-amount'),comment=find('#shift-reason'),next=find('#review-shift');
    function update(){
      amount=field.value;
      reason=comment.value;
      let value=validAmount(amount),error='';
      if(byNotes){
        value=0n;notes={};
        for(const field of dialog.querySelectorAll('[data-face]')){
          if(!field.value.trim())continue;
          if(!/^\d{1,10}$/.test(field.value)){value=null;break;}
          const qty=Number(field.value);
          notes[field.dataset.face]=qty;value+=BigInt(qty)*BigInt(field.dataset.face)*10000n;
        }
        if(value!==null&&!Object.keys(notes).length)value=null;
      }
      if(value===null&&(byNotes||amount))error=byNotes?'Ingresá cantidades enteras. Para una caja vacía ingresá 0.':'Usá un importe válido, sin separador de miles.';
      const after=value===null?null:count?value:before+(action==='IN'?value:-value);
      if(after!==null&&after<0n)error='El retiro supera el efectivo disponible.';
      if(after!==null&&after>=10n**18n)error='El saldo supera el máximo de caja.';
      if(!count&&value===0n)error='El importe debe ser mayor que cero.';
      const explanation=blind||!count||after!==null&&after!==before;
      find('#shift-reason-label').textContent=blind?'Origen del fondo · obligatorio':explanation?(count?'Motivo de la diferencia · obligatorio':'Motivo · obligatorio'):'Observaciones (opcional)';
      find('#shift-impact').innerHTML=blind?(after===null?'':row(names[action],cashText(after))):
        row(closing?'Efectivo esperado':opening?'Saldo anterior':'Disponible',cashText(before))+
        (after===null?'':count?row(names[action],cashText(after))+row(opening?'Ajuste inicial':'Arqueo',difference(decimal(after-before))):row('Saldo posterior',cashText(after)));
      find('.supply-error').textContent=error;
      next.disabled=!!error||value===null||explanation&&!reason.trim();
      return value;
    }
    if(closing)find('#shift-mode').onchange=e=>{
      byNotes=e.target.value==='notes';find('.cash-faces').hidden=!byNotes;find('#shift-amount-label').hidden=byNotes;update();
    };
    find('#inbound').oninput=update;
    next.onclick=()=>{
      const value=update();
      if(next.disabled)return;
      const body={action,accountId:a.id,amount:decimal(value),reason:reason.trim(),
        ...(cashier?{revision:a.revision}:{version:String(a.version)}),
        ...(opening?cashier?{}:{previousCloseId:all.find(t=>t.close)?.close.id??null}:{shiftId:active.open.id}),
        ...(byNotes?{denominations:notes}:{})};
      review({body,key:crypto.randomUUID()},false);
    };
    update();
  }

  function review(record,retry){
    const {body}=record,value=units(body.amount);
    const after=retry||blind?null:count?value:action==='IN'?before+value:before-value;
    const delta=after===null?null:after-before;
    show(retry?'Recuperar operación':'Revisá los datos',`<p>${labels[action]} · ${esc(a.name)}</p>
      <div class="supply-impact">
        ${after===null?'':row(closing?'Efectivo esperado':'Saldo anterior',cashText(before))}
        ${row(names[action],cashText(value))}
        ${after===null?'':count?row('Diferencia',difference(decimal(delta))):row('Saldo posterior',cashText(after))}
      </div>
      ${body.reason?`<p>${esc(body.reason)}</p>`:''}
      ${count&&delta!==null&&delta!==0n?'<p>Se registrará el ajuste y el saldo quedará en el importe contado.</p>':''}
      ${retry?'<p>No se recibió la confirmación. Volvé a consultar con los mismos datos para evitar duplicados.</p>':''}
      <p class="supply-error" role="alert"></p>
      <div class="shift-actions">${retry?'':'<button class="btn" id="edit-shift">Editar</button>'}
      <button class="primary" id="confirm-shift">${retry?'Recuperar operación':confirmations[action]}</button></div>`);
    const send=find('#confirm-shift'),back=find('#edit-shift'),close=find('#close-detail');
    if(back)back.onclick=edit;
    const cancel=e=>e.preventDefault();
    send.onclick=async()=>{
      if(send.disabled)return;
      const saved=localStorage.getItem(key);
      if(saved&&JSON.parse(saved).key!==record.key){
        show('Operación pendiente','Actualizá la caja para recuperar la operación pendiente.');return;
      }
      try{localStorage.setItem(key,JSON.stringify(record));}
      catch{find('.supply-error').textContent='Habilitá el almacenamiento del navegador antes de confirmar.';return;}
      send.disabled=close.disabled=true;
      if(back)back.disabled=true;
      dialog.addEventListener('cancel',cancel);
      try{
        const result=await api('/events/'+s.w.event.id+'/cash-shifts','POST',body,record.key);
        if(!result.operationId)throw Error('Respuesta incompleta');
        localStorage.removeItem(key);
        await reload();
        const turn=closing&&s.w&&shifts(s.w,a.id).find(t=>t.open.id===result.shiftId);
        show(success[action],turn?.close?closed(shiftReport(s.w,turn)):
          `<div class="supply-impact">${row('Saldo posterior',cashText(result.after))}</div>
           <p>${closing?'Actualizá Caja para descargar el cierre.':'El movimiento quedó registrado.'}</p>`);
      }catch(e){
        if(!localStorage.getItem(key)){
          show(success[action],'<p>Actualizá Caja para ver el resultado.</p>');
        }else if([400,403,404,409,422].includes(e.status)){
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
  else if(opening||active?.open.mine)edit();
}
