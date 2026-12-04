import {posTotals} from './pos-totals.js';
import {openImport} from './import.js';
import {dashboard,slugs,modes} from './pool.js';
import {icon} from './icons.js';
import * as view from './views.js';
import {getStockAlertThreshold,refreshStockAlertThreshold} from './stock-alerts.js';
const root=document.querySelector('#app'), dialog=document.querySelector('#detail');
const url=new URL(location.href);
const s={period:url.searchParams.get('periodo')||'evento',view:url.searchParams.get('vista')||'resumen',filter:url.searchParams.get('filtro')||'',w:null};
const event=url.searchParams.get('evento'), cart=new Map();
let busy=false, pending, receipt, query='', paymentError='';
const hiddenSeries=new Set();
async function api(path,method='GET',body,key){
 const r=await fetch(path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(data.error||'Error de conexión'),{status:r.status});
 return data;
}
const storage=()=> 'mp-sale:'+s.w.userId+':'+event;
function photo(name){
 return slugs[name]?'<img class="photo" src="/pool/productos/'+slugs[name]+'.png" alt="">':'';
}
function order(){
 const w=s.w, a=w.accounts.find(x=>x.currency===w.event.currency);
 if(receipt)return '<section class="panel"><h2>Venta confirmada</h2><p>'+view.money(receipt.total,receipt.currency)+' · Efectivo</p><p class="ref">'+view.esc(receipt.operationId)+'</p><button class="primary" data-next>Nueva venta</button></section>';
 const products=w.products.filter(p=>p.currency===a?.currency),lines=products.filter(p=>cart.has(p.id));
 let totals, totalsError;
 try{totals=posTotals(products,cart);}catch(e){totalsError=e.message;}
 const amount=totals?.total||'0.0000';
 const payLabel=busy?'Confirmando cobro…':pending?'Consultar cobro':'Cobrar '+view.money(amount,a?.currency)+' en efectivo';
 const paymentHint=paymentError || (pending && !busy?'Consultá el resultado del cobro pendiente antes de volver a cobrar.':'');
 const breakdown=pending?'':totalsError?'<p role="alert">'+view.esc(totalsError)+'</p>':'<div aria-label="Desglose de IVA"><small>Precios con IVA incluido · Desglose informativo</small><div class="row">Neto estimado <span>'+view.money(totals.net,a?.currency)+'</span></div>'+totals.taxes.map(t=>'<div class="row">'+(t.rate?'IVA '+t.rate+'%':'IVA 0% (exento)')+'<span>'+view.money(t.amount,a?.currency)+'</span></div>').join('')+'</div>';
 return (s.view==='venta'?'<p><a class="linkbtn" href="'+view.esc(view.href(s,'movimientos','ventas'))+'">Historial de ventas</a></p>' : '')+'<div class="pos-grid"><section><div class="search-line"><label><span class="sr-only">Buscar producto</span><input placeholder="Buscar producto…" id="search" value="'+view.esc(query)+'"></label><button type="button" disabled title="Escáner no disponible" aria-label="Escáner no disponible">⌗</button></div><div class="products">'+products.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())).map(p=>'<button class="product" data-add="'+p.id+'" '+(pending||Number(p.quantity)<1?'disabled':'')+'>'+photo(p.name)+'<span class="body"><strong>'+view.esc(p.name)+'</strong>'+view.money(p.price,p.currency)+'<small>'+view.n(p.quantity)+' disponibles</small></span></button>').join('')+'</div></section><aside class="panel cart"><h2> '+icon('pos')+'Pedido actual <b class="count" aria-label="Productos distintos">'+lines.length+'</b></h2>'+lines.map(p=>'<div class="row">'+view.esc(p.name)+'<div class="qty"><button data-minus="'+p.id+'" '+(pending?'disabled':'')+'>−</button>'+cart.get(p.id)+'<button data-add="'+p.id+'" '+(pending?'disabled':'')+'>+</button></div></div>').join('')+breakdown+'<p class="sum"><span>Total</span>'+view.money(pending?.body.amount||amount,a?.currency)+'</p>'+(paymentHint?'<p role="alert">'+view.esc(paymentHint)+'</p>':'')+'<button class="primary" data-pay '+(busy||(!pending&&(!lines.length||totalsError||!a))?'disabled':'')+'>'+icon('card')+payLabel+'</button>'+(s.view==='resumen'?'<div class="pay-brands">'+['visa','mastercard','mercado-pago','oca'].map(k=>'<button disabled aria-label="Pago con '+k+' no disponible" title="Medio no habilitado"><img src="/pool/pagos/'+k+'.png" alt=""></button>').join('')+'</div>':'')+'</aside></div><div class="mobile-total"><b>'+view.money(pending?.body.amount||amount,a?.currency)+'</b><button class="btn" data-cart>Ver pedido</button></div>';
}
function render(){
 const f={resumen:dashboard,venta:order,inventario:view.inventory,caja:view.ledger,movimientos:view.ledger,usuarios:view.users}[s.view]||view.dashboard;
 root.innerHTML=view.shell(s,(s.view==='venta'&&s.w.event.role==='VIEWER'||s.view==='usuarios'&&!(s.w.identity.platformAdmin&&s.w.event.role==='ADMIN'))?'<p>Permiso insuficiente.</p>':f(s));
 if(s.view==='resumen'){
   const stage=root.querySelector('.stage');
   const status=root.querySelector('.topbar .pill').outerHTML;
   const count=s.w.products.filter(p=>Number(p.quantity)<=getStockAlertThreshold()).length;
   root.querySelector('.topbar .pill').outerHTML='<div class="toolbar"><button data-alerts aria-label="Ver alertas de stock">'+icon('bell')+'<b>'+count+'</b></button><button data-profile aria-label="Ver mi usuario">'+icon('user')+'</button></div>';
   const period=root.querySelector('#period');period.id='banner-period';
   stage.querySelector('.topbar').insertAdjacentHTML('afterend','<div class="pool-banner"><img src="/pool/branding/banner-superior.png" alt="PoolXParty · Eventos y Experiencias"><div class="banner-meta">'+period.outerHTML+icon('calendar')+' '+view.date(s.w.event.startsAt)+' '+status+'</div></div>');
   period.remove();
   stage.classList.add('summary-stage');
   for(const key of hiddenSeries){
     root.querySelector('[data-series="'+key+'"]')?.setAttribute('display','none');
     root.querySelector('[data-hide="'+key+'"]')?.setAttribute('aria-pressed','false');
   }
   if(s.w.event.role!=='VIEWER'){
     root.querySelector('.layout').classList.add('triptych');
     stage.insertAdjacentHTML('afterend','<aside class="pool-pos" aria-label="Punto de venta"><h1>Punto de venta</h1><p>Venta en barra</p>'+order()+'</aside>');
   }
 }}
async function load(){
 try{
 if(!event){root.innerHTML=view.picker((await api('/events')).events);return;}
 s.w=await api('/events/'+event+'/workspace');s.stale=false;
 s.stockReceipts=JSON.parse(sessionStorage.getItem(storage()+':restocks')||'{}');
 const saved=JSON.parse(localStorage.getItem(storage())||'{}');pending=saved.pending;receipt=saved.receipt;
 const draft=JSON.parse(sessionStorage.getItem(storage()+':draft')||'[]');
 if(!cart.size&&!receipt)for(const [id,q] of draft)if(wellFormedDraft(id,q))cart.set(id,q);
 if(pending)for(const i of pending.body.items)cart.set(i.productId,Number(i.quantity));
 render();
 }catch(e){if(e.status===401){s.w=null;root.innerHTML=view.login();}else if(s.w&&!e.status){s.stale=true;render();}else{root.innerHTML='<main class="loading">'+view.esc(e.message)+' <a href="/app">Mis eventos</a> <button data-reload>Reintentar</button></main>';}}
}
function wellFormedDraft(id,q){return Number.isSafeInteger(q)&&q>0&&s.w.products.some(p=>p.id===id);}
function notify(msg){document.querySelector('#notice').textContent=msg;}
function syncVisibility(){document.documentElement.toggleAttribute('data-mp-hidden',document.hidden);}
document.addEventListener('visibilitychange',syncVisibility);
syncVisibility();
window.addEventListener('pageshow',()=>{
 root.querySelector('.is-leaving')?.classList.remove('is-leaving');
 root.querySelector('.mp-card[aria-pressed=true]')?.setAttribute('aria-pressed','false');
});
root.addEventListener('error',e=>{
 if(e.target.matches?.('.mp-cover img'))e.target.remove();
},true);
function detail(html){document.querySelector('#detail-content').innerHTML=html;if(!dialog.open)dialog.showModal();}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
   if(b.hasAttribute('data-password')){
     const input=b.form.elements.password, show=input.type==='password';
     input.type=show?'text':'password'; b.textContent=show?'Ocultar':'Mostrar';
     b.setAttribute('aria-label',b.textContent+' contraseña');return;
   }
   if(b.dataset.eventUrl){
     const section=b.closest('.mp-events');if(section.classList.contains('is-leaving'))return;
     b.setAttribute('aria-pressed','true');section.classList.add('is-leaving');
     if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,200));
     location.assign(b.dataset.eventUrl);return;
   }
   if(b.hasAttribute('data-import'))openImport({event,userId:s.w.userId,api,detail,reload:load});
   if(b.hasAttribute('data-alerts')){detail('<h2>Alertas de stock</h2>'+root.querySelector('.alerts').innerHTML.replace(/<h2[\s\S]*?<\/h2>/,''));}
 if(b.hasAttribute('data-profile'))detail('<h2>'+view.esc(s.w.identity.name)+'</h2><p>'+view.roles[s.w.event.role]+' · '+view.esc(s.w.event.name)+'</p>');
 if(b.dataset.mode){modes[b.dataset.mode]=b.textContent;render();}
 if(b.dataset.hide){const key=b.dataset.hide;if(hiddenSeries.has(key))hiddenSeries.delete(key);else hiddenSeries.add(key);render();root.querySelector('[data-hide="'+key+'"]')?.focus();}
 if(b.matches('.mobile-menu'))document.querySelector('.layout').classList.toggle('open');
 if(b.hasAttribute('data-cart'))document.querySelector('.cart')?.scrollIntoView();
 if(b.id==='close-detail')dialog.close();
 if(b.hasAttribute('data-reload'))await load();
 if(b.hasAttribute('data-logout')){await api('/auth/logout','POST');location.href='/app';}
 if(b.dataset.op)detail(view.operation(s,s.w.operations.find(o=>o.id===b.dataset.op)));
 if(b.dataset.product)detail(view.productDetail(s,s.w.products.find(p=>p.id===b.dataset.product)));
 if((b.dataset.add||b.dataset.minus)&&!pending&&!busy){const id=b.dataset.add||b.dataset.minus,p=s.w.products.find(x=>x.id===id),q=Math.min(Math.floor(Number(p.quantity)),(cart.get(id)||0)+(b.dataset.add?1:-1));if(q>0)cart.set(id,q);else cart.delete(id);sessionStorage.setItem(storage()+':draft',JSON.stringify([...cart]));render();}
 if(b.hasAttribute('data-next')){localStorage.removeItem(storage());receipt=null;cart.clear();await load();}
 if(b.hasAttribute('data-pay')&&!busy){busy=true;paymentError='';
 try{if(!pending){const a=s.w.accounts.find(x=>x.currency===s.w.event.currency);pending={key:crypto.randomUUID(),body:{accountId:a.id,currency:a.currency,amount:posTotals(s.w.products,cart).total,items:[...cart].map(([productId,q])=>({productId,quantity:String(q)}))}};}
 localStorage.setItem(storage(),JSON.stringify({pending}));render();
 receipt=await api('/events/'+event+'/sales/cash','POST',pending.body,pending.key);localStorage.setItem(storage(),JSON.stringify({receipt}));pending=null;cart.clear();sessionStorage.removeItem(storage()+':draft');notify('');
 }catch(err){
   if(err.status===409){localStorage.removeItem(storage());pending=null;await load();}
   paymentError=!err.status||err.status>=500?'No recibimos la confirmación. Usá «Consultar cobro» antes de volver a cobrar.':err.message;
 }finally{busy=false;render();}}
 }catch(err){notify(err.message);}
});
document.addEventListener('change',e=>{if(['period','banner-period'].includes(e.target.id)){url.searchParams.set('periodo',e.target.value);url.searchParams.delete('filtro');location.href=url.href;}});
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;render();const field=document.querySelector('#search');field.focus();field.setSelectionRange(query.length,query.length);}});
async function submitRestock(form, body) {
 const productId = form.dataset.id;
 const store = storage()+':restocks';
 const request = s.stockReceipts[productId] || {key:crypto.randomUUID(),body:{...body,productId}};
 s.stockReceipts[productId] = request;
 sessionStorage.setItem(store, JSON.stringify(s.stockReceipts));
 const status = form.querySelector('[role=status]');
 const inputs = [form.elements.quantity, form.elements.reason];
 for (const input of inputs) input.readOnly = true;
 status.textContent = 'Consultando la confirmación…';
 let result;
 try {
   result = await api('/events/'+event+'/inventory/receipts','POST',request.body,request.key);
 } catch (err) {
   if ([400,404,409,413].includes(err.status)) {
     delete s.stockReceipts[productId];
     sessionStorage.setItem(store, JSON.stringify(s.stockReceipts));
     for (const input of inputs) input.readOnly = false;
     form.querySelector('button').textContent = 'Confirmar reposición';
     status.textContent = err.message;
   } else {
     form.querySelector('button').textContent = 'Recuperar confirmación';
     status.textContent = 'Quedó pendiente la confirmación. Reintentá con las mismas unidades y motivo.';
   }
   render();
   return;
 }
 delete s.stockReceipts[productId];
 sessionStorage.setItem(store, JSON.stringify(s.stockReceipts));
 if (form.isConnected && dialog.open) dialog.close();
 await load();
 notify('Reposición confirmada · '+view.n(result.quantityBefore)+' → '+view.n(result.quantityAfter)+' unidades');
}
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target,body=Object.fromEntries(new FormData(form));
 const submit=e.submitter || form.querySelector('button[type=submit],button:not([type])');
 if(submit.disabled)return;
 if(form.id==='login'){
   let firstInvalid;
   form.querySelector('[role=alert]').textContent='';
   for(const input of [form.elements.email,form.elements.password]){
     const valid=input.validity.valid, email=input.name==='email';
     const help=document.getElementById(input.getAttribute('aria-describedby'));
     help.textContent=email?(valid?'Usá el correo de tu cuenta.':'Revisá el correo electrónico.'):'Ingresá tu contraseña.';
     help.classList.toggle('mp-invalid',!valid);input.setAttribute('aria-invalid',String(!valid));
     if(!valid && !firstInvalid)firstInvalid=input;
   }
   if(firstInvalid){firstInvalid.focus();return;}
   submit.textContent='Ingresando…';
 }
 submit.disabled=true;
 try{if(form.id==='login'){await api('/auth/login','POST',body);await load();}
 if(form.id==='access'){await api('/admin/events/'+event+'/access','PUT',body);await load();notify('Acceso guardado');}
 if(form.id==='newuser'){await api('/admin/users','POST',body);form.reset();notify('Usuario creado. Asignale acceso al evento.');}
 if(form.id==='restock')await submitRestock(form,body);
 }catch(err){
   if(form.id==='login')form.querySelector('[role=alert]').textContent=err.message;
   else notify(err.message);
 }finally{submit.disabled=false;if(form.id==='login')submit.textContent='Iniciar sesión';}
});
await load();
refreshStockAlertThreshold().then(()=>{if(s.w&&s.view==='resumen'&&!dialog.open)render();});
setInterval(()=>{if(!document.hidden&&s.w&&s.view==='resumen'&&!dialog.open&&!busy&&!root.querySelector('.pool-pos :focus'))load();},10000);
