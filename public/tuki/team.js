import {esc,roles,personLabel,href} from '../views.js';
import {icon} from '../icons.js';

const actions={STAFF_INVITED:'Invitación creada',STAFF_RENEWED:'Enlace renovado',STAFF_ROLE:'Cambio de rol',
  STAFF_ACTIVATED:'Cuenta activada',STAFF_SUSPENDED:'Acceso suspendido',STAFF_RESTORED:'Acceso restablecido'};
const titles={invite:'Invitar persona',renew:'Generar otro enlace',role:'Cambiar rol',suspend:'Suspender acceso',restore:'Restablecer acceso'};
const confirm={invite:'Crear enlace privado',renew:'Generar enlace',role:'Guardar rol',suspend:'Suspender acceso',restore:'Restablecer acceso'};
const stamp=value=>new Date(value).toLocaleString('es-UY',{timeZone:'America/Montevideo',dateStyle:'short',timeStyle:'short'});
const label=m=>esc(personLabel(m.name,m.id));
const roleOptions=current=>['OPERATOR','VIEWER','ADMIN'].map(key=>
  '<option value="'+key+'" '+(current===key?'selected':'')+'>'+roles[key]+'</option>').join('');
const hint=`<details class="team-help"><summary>¿Qué puede hacer cada rol?</summary>
  <p><b>Cajero</b> · Cobra y consulta sus ventas, abre su turno y cierra con arqueo. Solo ve su propia caja y no accede a informes generales.</p>
  <p><b>Administración</b> · Consulta todo el evento y sus informes. Gestiona ventas, caja, compras, proveedores, stock y devoluciones.</p>
  <p><b>Solo lectura</b> · Consulta y exporta información de todo el evento sin registrar operaciones.</p>
  <p>Solo el titular administra los accesos. Cada operación conserva el nombre y el identificador de quien la realizó.</p></details>`;

function memberCard(s,m,disabled,activeShifts,counts){
  const w=s.w;
  const count=counts.get(m.id)||0;
  const link=href({...s,period:'evento'},'movimientos')+'&responsable='+m.id;
  const suspended=m.status!=='ACTIVE',pending=!m.activated;
  const latest=w.teamAudit.find(a=>a.userId===m.id);
  const open=activeShifts.has(m.id);
  const current=latest?.expiresAt&&Date.parse(latest.expiresAt)>Date.now();
  const info=open?'Turno abierto':suspended?'Suspendido':!pending?'Activo':current?'Invitación pendiente':'Falta un enlace';
  const action=k=>'<button class="btn" data-team="'+k+'" data-user="'+m.id+'" '+(disabled||open?'disabled':'')+'>'+titles[k]+'</button>';
  const initials=m.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
  return `<article class="team-person">
    <span class="team-initials" aria-hidden="true">${esc(initials)}</span>
    <div class="team-identity"><h3>${esc(m.name)}${m.id===w.userId?' · Vos':''}</h3>
    <small>${m.platformAdmin?'Titular':roles[m.role]} · #${m.id.slice(-8).toUpperCase()}</small>
    <small>${m.platformAdmin?'Usuario admin':esc(m.email)}</small>
    ${count?`<a class="team-ops" href="${esc(link)}">Ver ${count} ${count===1?'operación':'operaciones'}</a>`:''}</div>
    <span class="team-status ${suspended?'off':pending?'pending':''}">${info}</span>
    ${m.platformAdmin?'':`<div class="team-actions">
      ${open?'<small>Para editar el acceso, primero debe cerrar su turno.</small>':suspended?action('restore'):
        (pending?action('renew'):'')+action('role')+action('suspend')}
    </div>`}
  </article>`;
}

export function teamView(s){
  const {w}=s;
  const disabled=s.stale||w.event.status!=='ACTIVE';
  const people=[...w.members].sort((a,b)=>Number(b.platformAdmin)-Number(a.platformAdmin));
  const pending=people.filter(p=>!p.activated&&p.status==='ACTIVE').length;
  const active=people.filter(p=>p.activated&&p.status==='ACTIVE').length;
  const names=new Map(people.map(p=>[p.id,label(p)]));
  const closed=new Set(w.operations.filter(o=>o.type==='CASH_CLOSE').map(o=>o.shift?.shiftId));
  const activeShifts=new Set(),counts=new Map();
  for(const op of w.operations){
    counts.set(op.operatorId,(counts.get(op.operatorId)||0)+1);
    if(op.type==='CASH_OPEN'&&!closed.has(op.id))activeShifts.add(op.operatorId);
  }
  const history=w.teamAudit.map(a=>`<li><b>${actions[a.action]}</b> · ${names.get(a.userId)||esc(a.userId)}
    <small>${a.action==='STAFF_ROLE'?roles[a.previousRole]+' → ':''}${roles[a.role]} · ${stamp(a.at)} · Por ${names.get(a.actorId)||esc(a.actorId)}</small></li>`).join('');
  return `<div class="team">
    <section class="panel"><div class="team-head">
      <div><h2>Equipo del evento</h2><small>${active} con acceso · ${pending} por activar</small></div>
      <button class="btn" data-reload>${icon('refresh')} Actualizar</button>
      <button class="primary" data-team="invite" ${disabled?'disabled':''}>${icon('team')} Invitar persona</button>
    </div>${hint}
    <div class="team-people">${people.map(m=>memberCard(s,m,disabled,activeShifts,counts)).join('')}</div></section>
    <section class="panel"><details><summary>Historial de accesos y permisos · ${w.teamAudit.length}</summary>
      <ol>${history||'<li>Acá aparecerán las invitaciones y los cambios de acceso.</li>'}</ol></details></section>
  </div>`;
}

export function teamDialog(s,button,detail){
  const action=button.dataset.team;
  const member=s.w.members.find(m=>m.id===button.dataset.user);
  if(action==='copy'){
    const field=document.querySelector('#team-link');
    field.select();
    if(!navigator.clipboard){button.textContent='Copiá el enlace seleccionado';return;}
    return navigator.clipboard.writeText(field.value).then(()=>{button.textContent='Enlace copiado';},
      ()=>{button.textContent='Copiá el enlace seleccionado';});
  }
  if(!s.w.identity.platformAdmin||!titles[action]||s.stale)return;
  const notes={
    invite:'Usá el correo personal con el que va a ingresar. Cada integrante elige su contraseña.',
    renew:'El enlace anterior dejará de funcionar. Compartí el nuevo enlace solo con esta persona.',
    role:member?.activated?'Al guardar un rol distinto, la persona deberá volver a iniciar sesión.':'Si cambiás el rol, después generá otro enlace.',
    suspend:'Se cerrarán sus sesiones y se bloqueará el ingreso. Se conservarán sus operaciones.',
    restore:member?.activated?'Podrá ingresar otra vez con su contraseña.':'Después de restablecer el acceso, generá otro enlace.'
  };
  detail(`<form class="form team-form" id="team-action" data-action="${action}" data-user="${member?.id||''}">
    <h2>${titles[action]}</h2>${member?'<b>'+label(member)+'</b><small>'+esc(member.email)+'</small>':''}
    <p>${notes[action]}</p>
    ${action==='invite'?`<label>Nombre y apellido<input name="name" required maxlength="150" autocomplete="off"></label>
      <label>Correo electrónico<input name="email" type="email" required maxlength="255" autocomplete="off" autocapitalize="none"></label>`:''}
    ${['invite','role'].includes(action)?`<label>Rol<select name="role">${roleOptions(member?.role||'OPERATOR')}</select></label>${hint}`:''}
    <p role="alert"></p><button type="submit" class="primary">${confirm[action]}</button></form>`);
  document.querySelector('#team-action :is(input,select)')?.focus();
}

export async function saveTeam({s,form,body,api,detail,reload,notify,dialog}){
  const {action,user}=form.dataset;
  try{
    const result=await api('/admin/events/'+s.w.event.id+'/team','POST',{...body,action,userId:user||undefined});
    if(result.token){
      const url=new URL('/app',location.origin);
      url.hash='equipo='+result.token;
      const email=body.email||s.w.members.find(m=>m.id===user)?.email;
      detail(`<div class="team-form"><h2>Invitación lista</h2>
        <p>Compartí este enlace en privado con <b>${esc(email)}</b>. No se envió ningún correo.</p>
        <small>Válido una sola vez hasta el ${stamp(result.expiresAt)} (Uruguay). Al cerrar esta ventana solo podrás generar uno nuevo.</small>
        <label>Enlace privado<input readonly id="team-link" value="${esc(url.href)}"></label>
        <button type="button" class="primary" data-team="copy">Copiar enlace</button></div>`);
      dialog.addEventListener('close',()=>document.querySelector('#team-link')?.closest('.team-form')?.remove(),{once:true});
    }else{
      dialog.close();
      notify(action==='role'?'Rol guardado':action==='restore'?'Acceso restablecido':'Acceso suspendido');
    }
    await reload();
  }catch(err){
    if(form.isConnected)form.querySelector('[role=alert]').textContent=err.message;
    else notify(err.message);
  }
}
