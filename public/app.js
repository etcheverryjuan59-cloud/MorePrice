import {buildFigure} from './tuki/model.js';
import {posTotals} from './pos-totals.js';
import {openImport} from './import.js';
import {downloadReport} from './tuki/reports.js';
import * as shop from './tuki/shop.js';
import {teamView,teamDialog,saveTeam} from './tuki/team.js';
import {historyView,openSupply} from './tuki/supply.js';
import {accountsView,openPayment,accountLink,accountDetails} from './tuki/accounts.js';
import {salesView,refundDetail,handleRefund,filterSales} from './tuki/refunds.js';
import {cashView,handleShift} from './tuki/cash-shifts.js';
import {shiftBody,shiftWarning} from './tuki/shift-ledger.js';
import {dashboard,slugs,modes} from './pool.js';
import {icon} from './icons.js';
import * as view from './views.js';
import {getStockAlertThreshold,refreshStockAlertThreshold} from './stock-alerts.js';
document.documentElement.dataset.theme=localStorage.getItem('tuki.theme')||'light';
const root=document.querySelector('#app'), dialog=document.querySelector('#detail');
const url=new URL(location.href);
// El fragmento privado se consume en memoria y se quita del historial de navegación.
const fragment=new URLSearchParams(url.hash.slice(1));
const teamActivation=fragment.has('equipo');
let activation=fragment.get(teamActivation?'equipo':'activar');
fragment.delete('equipo');
fragment.delete('activar');
if(activation){url.hash='';history.replaceState(null,'',url.href);}
const publicSite=['tuki-uy.vercel.app','more-price.vercel.app','more-price-armhel-ferreteria.vercel.app'].includes(location.hostname);
if(publicSite||activation)url.searchParams.delete('prueba');
const s={period:url.searchParams.get('periodo')||'evento',view:url.searchParams.get('vista')||'resumen',filter:url.searchParams.get('filtro')||'',w:null};
const event=url.searchParams.get('evento'), cart=new Map();
if(s.view==='movimientos')s.responsible=url.searchParams.get('responsable')||'';
const purchaseTrial=!event&&url.searchParams.get('prueba')==='1'&&url.searchParams.get('bebidas')==='1'&&['compras','cuentas','caja','ventas'].includes(s.view);
let busy=false, pending, receipt, query='';
const hiddenSeries=new Set();
// Una cookie es común a las pestañas. No conservar en pantalla los datos
// del usuario anterior después de ingresar o salir en otra pestaña de Tuki.
let leaving=false;
const accountSignal='tuki.account.changed';
function leaveWorkspace(){
 if(leaving)return;
 leaving=true;
 dialog.close();sheet.close();
 root.replaceChildren();sheetBody.replaceChildren();
 document.querySelector('#detail-content').replaceChildren();
 document.querySelector('#notice').textContent='';
 location.replace('/app');
}
function signalAccountChange(){
 localStorage.setItem(accountSignal,crypto.randomUUID());
}
window.addEventListener('storage',e=>{
 if(e.key===accountSignal&&(signedIn||s.w))leaveWorkspace();
});
window.addEventListener('pageshow',e=>{
 if(e.persisted&&(signedIn||s.w))leaveWorkspace();
});
async function api(path,method='GET',body,key){
 const expected=s.w?.userId&&!['/auth/login','/auth/activate','/auth/team-activate'].includes(path)?{'X-Tuki-User':s.w.userId}:{};
 const r=await fetch(path,{method,headers:{...expected,...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
 const data=await r.json().catch(()=>({}));
 if(r.status===401&&expected['X-Tuki-User'])leaveWorkspace();
 if(!r.ok)throw Object.assign(new Error(data.error||'Error de conexión'),{status:r.status});
 return data;
}
const storage=()=> 'mp-sale:'+s.w.userId+':'+event;
function photo(name){
 return slugs[name]?'<img class="photo" src="/pool/productos/'+slugs[name]+'.png" alt="">':'';
}
const portrait=matchMedia('(max-width:640px) and (orientation:portrait)');
const sheet=document.createElement('dialog');
sheet.className='order-sheet';
sheet.setAttribute('aria-label','Pedido actual');
sheet.innerHTML='<header><strong>Pedido actual</strong><button type="button" data-dismiss> Cerrar </button></header><div class="sheet-body"></div><div role="status"></div>';
document.body.append(sheet);
const sheetBody=sheet.querySelector('.sheet-body');
let catalogY=0;
function updateSheet(){
 const content=root.querySelector('.pos-grid>.cart');
 if(!content)return;
 const y=sheetBody.scrollTop;
 sheetBody.replaceChildren(content);
 sheetBody.scrollTop=y;
}
function openOrder(){
 catalogY=window.scrollY;
 sheet.querySelector('[role=status]').textContent='';
 updateSheet();
 sheet.showModal();
 sheetBody.scrollTop=0;
}
function closeOrder(){
 if(busy)return;
 if(receipt){localStorage.removeItem(storage());receipt=null;cart.clear()}
 sheet.close();
 sheetBody.replaceChildren();
 render();
 window.scrollTo(0,catalogY);
}
sheet.addEventListener('cancel',e=>{e.preventDefault();closeOrder()});
sheet.addEventListener('click',e=>{
 if(e.target.closest('[data-dismiss]')||e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top)closeOrder();
});
portrait.addEventListener('change',()=>{
 if(sheet.open&&!portrait.matches&&!busy)closeOrder();
 else if(s.w&&['venta','resumen'].includes(s.view)&&!sheet.open)render();
});
function quantityControls(product){
 const count=cart.get(product.id)||0;
 const name=view.esc(product.name);
 const locked=busy||pending;
 return `<div class="qty" role="group" aria-label="Cantidad de ${name}">
   <button type="button" data-minus="${product.id}" aria-label="Quitar una unidad de ${name}" ${locked||count===0?'disabled':''}>−</button>
   <span aria-live="polite">${count}</span>
   <button type="button" data-add="${product.id}" aria-label="Agregar una unidad de ${name}" ${locked||count>=Math.floor(Number(product.quantity))?'disabled':''}>+</button>
 </div>`;
}
function productCard(product){
 const info=(shop.imageFor(product)||photo(product.name))+'<span class="body"><strong>'+view.esc(product.name)+'</strong>'+view.money(product.price,product.currency)+'<small>'+view.n(product.quantity)+' disponibles</small></span>';
 if(portrait.matches)return '<article class="product touch-product">'+info+quantityControls(product)+'</article>';
 return '<button class="product" data-add="'+product.id+'" '+(pending||Number(product.quantity)<1?'disabled':'')+'>'+info+'</button>';
}
function ticketButton(id){
 return '<button type="button" class="btn" data-ticket="'+view.esc(id)+'">Descargar ticket PDF</button>';
}
function order(){
 const w=s.w, a=w.accounts.find(x=>x.currency===w.event.currency);
 const cashWarning=pending?'':shiftWarning(s,a?.id);

 if(receipt&&!sheet.open)return '<section class="panel"><h2>Venta confirmada</h2><p>'+view.money(receipt.total,receipt.currency)+' · Efectivo</p><p class="ref">'+view.esc(receipt.operationId)+'</p>'+ticketButton(receipt.operationId)+'<button class="primary" data-next>Nueva venta</button></section>';
 const products=w.products.filter(p=>p.currency===a?.currency),lines=products.filter(p=>cart.has(p.id));
 const choices=w.drinks?shop.filtered(s,products,query):products.filter(p=>(p.name+' '+(p.sku||'')).toLowerCase().includes(query.toLowerCase()));
 const visible=w.drinks?choices.slice(0,s.shop.limit):choices;
 const filters=w.drinks?shop.filters(s,choices.length):'';
 const more=w.drinks?shop.more(s,choices.length):'';
 const buyer=w.drinks?shop.selectCustomer(s,pending||busy):'';
 let totals, totalsError;
 try{totals=posTotals(products,cart);}catch(e){totalsError=e.message;}
 const amount=totals?.total||'0.0000';
 const units=[...cart.values()].reduce((sum,qty)=>sum+qty,0);
 const breakdown=pending?'':totalsError?'<p role="alert">'+view.esc(totalsError)+'</p>':'<div aria-label="Desglose de IVA"><small>Precios con IVA incluido · Desglose informativo</small><div class="row">Neto estimado <span>'+view.money(totals.net,a?.currency)+'</span></div>'+totals.taxes.map(t=>'<div class="row">'+(t.rate?'IVA '+t.rate+'%':'IVA 0% (exento)')+'<span>'+view.money(t.amount,a?.currency)+'</span></div>').join('')+'</div>';
 return '<div class="pos-grid"><section><div class="search-line"><label><span class="sr-only">Buscar producto</span><input placeholder="Buscar producto…" id="search" value="'+view.esc(query)+'"></label><button type="button" disabled title="Escáner no disponible" aria-label="Escáner no disponible">⌗</button></div>'+filters+'<div class="products">'+visible.map(productCard).join('')+'</div>'+more+'</section><aside class="panel cart"><h2> '+icon('pos')+'Pedido actual <b class="count" aria-label="Productos distintos">'+lines.length+'</b></h2>'+buyer+lines.map(p=>'<div class="row">'+view.esc(p.name)+quantityControls(p)+'<button class="remove-line" data-remove="'+p.id+'" aria-label="Eliminar '+view.esc(p.name)+'" '+(pending?'disabled':'')+'>Eliminar</button></div>').join('')+breakdown+'<p class="sum"><span>Total</span>'+view.money(pending?.body.amount||amount,a?.currency)+'</p>'+cashWarning+'<button class="primary" data-pay '+(busy||(!pending&&(!!cashWarning||!lines.length||totalsError||!a))?'disabled':'')+'>'+icon('card')+(pending?'Recuperar confirmación':'Cobrar en efectivo')+'</button><div class="pay-brands">'+['visa','mastercard','mercado-pago','oca'].map(k=>'<button disabled aria-label="Pago con '+k+' no disponible" title="Medio no habilitado"><img src="/pool/pagos/'+k+'.png" alt=""></button>').join('')+'</div></aside></div><div class="mobile-total"><div aria-live="polite"><small class="mobile-units">'+units+(units===1?' artículo':' artículos')+' · Total</small><b>'+view.money(pending?.body.amount||amount,a?.currency)+'</b></div><button class="btn" data-cart>Ver pedido</button></div>';
}
function labelTableFields(container){
 for(const table of container.querySelectorAll('table[data-fields]')){
   const headings=Array.from(table.tHead.rows[0].cells,cell=>cell.textContent);
   for(const row of table.tBodies[0].rows){
     Array.from(row.cells).forEach((cell,i)=>{cell.dataset.field=headings[i]||''});
   }
 }
}
function render(){
 if(leaving||!s.w)return;
 if(!view.canOpen(s.w,s.view)){
   root.innerHTML=view.shell(s,'<p>Permiso insuficiente.</p>');
   return;
 }
 const inventory=state=>state.w.drinks?shop.inventory(state,p=>'<button class="linkbtn" data-product="'+p.id+'">'+(state.stockReceipts[p.id]?'Recuperar reposición':'Ver producto')+'</button>'):view.inventory(state);
 const f={resumen:view.dashboard,venta:order,inventario:inventory,caja:(s.w.cashier||s.w.drinks?.shifts)?cashView:view.ledger,ventas:(s.w.cashier||s.w.drinks?.shifts)?salesView:view.ledger,movimientos:view.ledger,usuarios:s.w.drinks?.live?teamView:view.users,clientes:shop.directories,proveedores:shop.directories,compras:historyView,cuentas:accountsView}[s.view];
 root.innerHTML=view.shell(s,f(s));
 if(sheet.open){
   sheet.querySelector('[data-dismiss]').disabled=busy;
   if(receipt){
     sheetBody.innerHTML='<section class="panel"><h2>Venta confirmada</h2><p>'+view.money(receipt.total,receipt.currency)+' · Efectivo</p><p class="ref">'+view.esc(receipt.operationId)+'</p>'+ticketButton(receipt.operationId)+'<button class="primary" data-next>Nueva venta</button></section>';
   }else updateSheet();
   window.scrollTo(0,catalogY);
 }
 labelTableFields(root);
 if(s.view==='resumen'){
   const details=document.createElement('details');
   details.className='live-analytics';
   details.innerHTML=(s.w.drinks?.shifts?'<summary>Análisis de ventas brutas por producto y medio de pago</summary>':'<summary>Análisis por producto y medio de pago</summary>')+dashboard(s);
   root.querySelector('.content').append(details);
   details.open=s.analyticsOpen||false;
   details.ontoggle=()=>{if(details.isConnected)s.analyticsOpen=details.open};
   for(const key of hiddenSeries){
     details.querySelector('[data-series="'+key+'"]')?.setAttribute('display','none');
     details.querySelector('[data-hide="'+key+'"]')?.setAttribute('aria-pressed','false');
   }
 }
}
function renderLogin(){
 // La consulta inicial de sesión puede terminar cuando ya se está escribiendo.
 if(root.querySelector('#login'))return;
 root.innerHTML=view.login();
 buildFigure(root.querySelector('.model'));
 const access=root.querySelector('#login');
 if(publicSite||activation)access.querySelector('.demo-entry')?.remove();
 if(activation){
   access.querySelector('h1').textContent='Activá tu cuenta';
   access.querySelector('p').textContent=teamActivation?'Elegí una contraseña de al menos 15 caracteres. Después ingresarás con tu correo personal.':'Tu usuario es admin. Elegí una contraseña de al menos 15 caracteres.';
   const email=access.elements.namedItem('email');
   if(teamActivation)email.closest('label').remove();
   else {email.value='admin';email.readOnly=true;email.closest('label').firstChild.textContent='Usuario';}
   const password=access.elements.namedItem('password');
   password.minLength=15;password.autocomplete='new-password';
   const confirmation=password.closest('label').cloneNode(true);
   confirmation.firstChild.textContent='Repetí la contraseña';
   confirmation.querySelector('input').name='confirm';
   password.closest('label').after(confirmation);
   access.querySelector('[type=submit]').textContent='Activar e ingresar';
   access.insertAdjacentHTML('beforeend','<a class="demo-entry" href="/app">Ya tengo contraseña</a>');
   return;
 }
 if(url.searchParams.get('prueba')==='1'){
   const form=root.querySelector('#login');
   const trial=document.createElement('button');
   trial.type='button';trial.className='primary';trial.dataset.previewTrial='';
   trial.textContent='Probar punto de venta';
   form.querySelector('p').after(trial);
   if(url.searchParams.get('bebidas')==='1'){
     const demo=form.querySelector('.demo-entry');
     form.querySelector('h1').textContent='Barra de prueba';
     form.querySelector('p').textContent='Ventas, compras e importaciones se guardan en el evento de prueba. Precios simulados en UYU.';
     trial.textContent=purchaseTrial?(s.view==='ventas'?'Entrar a Ventas':s.view==='caja'?'Entrar a Caja':s.view==='cuentas'?'Ver cuentas corrientes':'Entrar a Compras'):'Entrar a la barra de prueba';
     demo.href='/tuki/index.html?bebidas=1#entrar';
     demo.textContent='Simular compras sin guardar cambios';
     trial.after(demo);
     const options=document.createElement('details');
     options.innerHTML='<summary>Ingresar con mi cuenta</summary>';
     options.className='drink-account';
     options.append(...form.querySelectorAll('label, button[type=submit]'));
     form.append(options);
   }
 }
}
let signedIn=false;
async function accountAppearance(){
 if(signedIn)return;
 signedIn=true;
 try{const {theme}=await api('/auth/appearance'); document.documentElement.dataset.theme=theme;localStorage.setItem('tuki.theme',theme)}catch{notify('Preferencia de cuenta no disponible.')}
}
async function load(){
 try{
 if(!event){const data=await api('/events');root.innerHTML=view.picker(data.events);await accountAppearance();return;}
 s.w=await api('/events/'+event+'/workspace');s.stale=false;await accountAppearance();
 shop.prepare(s,url);
 s.stockReceipts=s.w.cashier?{}:JSON.parse(sessionStorage.getItem(storage()+':restocks')||'{}');
 if(s.view==='venta'&&view.canOpen(s.w,s.view)){
   const saved=JSON.parse(localStorage.getItem(storage())||'{}');
   pending=saved.pending;
   receipt=saved.receipt;
   if(s.w.cashier&&receipt&&!s.w.operations.some(o=>o.id===receipt.operationId&&o.saleId&&o.operatorId===s.w.userId))receipt=null;
 }
 if(s.w.drinks&&!s.w.cashier&&s.view==='venta'){
   const key=storage()+':buyer';
   const id=pending?pending.body.testCustomer:url.searchParams.get('cliente')||sessionStorage.getItem(key);
   s.shop.customer=shop.customer(s,id)?.id||'';
   if(url.searchParams.has('cliente')){
     url.searchParams.delete('cliente');history.replaceState(null,'',url);
     if(!pending&&!receipt)sessionStorage.setItem(key,s.shop.customer);
   }
 }
 if(s.view==='venta'&&view.canOpen(s.w,s.view)){
   const draft=JSON.parse(sessionStorage.getItem(storage()+':draft')||'[]');
   if(!cart.size&&!receipt)for(const [id,q] of draft)if(wellFormedDraft(id,q))cart.set(id,q);
   if(pending)for(const i of pending.body.items)cart.set(i.productId,Number(i.quantity));
 }
 render();
 }catch(e){if(e.status===401){signedIn=false;s.w=null;renderLogin();}else if(!event&&!s.w){renderLogin();notify('El servicio de cuentas no está disponible. Podés entrar a la demo.');}else if(s.w&&!e.status){s.stale=true;render();}else{root.innerHTML='<main class="loading">'+view.esc(e.message)+' <a href="/app">Mis eventos</a> <button data-reload>Reintentar</button></main>';}}
}
function wellFormedDraft(id,q){return Number.isSafeInteger(q)&&q>0&&s.w.products.some(p=>p.id===id);}
function notify(msg){(sheet.open?sheet.querySelector('[role=status]'):document.querySelector('#notice')).textContent=msg;}
function detail(html){document.querySelector('#detail-content').innerHTML=html;labelTableFields(dialog);if(!dialog.open)dialog.showModal();}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
   if(b.hasAttribute('data-preview-trial')){
     b.disabled=true;
     try{
       const {eventId}=await api('/auth/preview-trial','POST',{});
       location.assign('/app?'+new URLSearchParams({evento:eventId,vista:purchaseTrial?s.view:'venta'}));
     }finally{b.disabled=false}
     return;
   }
   if(b.hasAttribute('data-password')){
     const field=b.closest('label').querySelector('input');
     field.type=field.type==='password'?'text':'password';
     b.textContent=field.type==='password'?'Mostrar':'Ocultar';
   }
   if(b.hasAttribute('data-theme')){
     const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
     document.documentElement.dataset.theme=theme;localStorage.setItem('tuki.theme',theme);
     if(signedIn)await api('/auth/appearance/'+theme,'PUT');
   }
   if(s.w?.cashier&&b.matches('[data-export],[data-import],[data-load-products],[data-buy],[data-settle],[data-statement],[data-product],[data-refund],[data-refund-pdf],[data-team]'))return;
   if(b.dataset.team){await teamDialog(s,b,detail);return;}
   if(b.dataset.refund||b.dataset.refundPdf){handleRefund({s,detail,api,reload:load},b);return;}
   if(b.hasAttribute('data-shift')||b.hasAttribute('data-shift-pdf')||b.hasAttribute('data-shift-details')){
     await handleShift({s,detail,api,reload:load},b);
     return;
   }
   if(b.dataset.statement){location.assign(accountLink(s,b.dataset.statement));return;}
   if(b.hasAttribute('data-settle')){
     openPayment({s,api,detail,reload:load},b.dataset.settle,b.dataset.credit);
     return;
   }
   if(b.hasAttribute('data-buy')||b.hasAttribute('data-load-products')){
     openSupply({s,api,detail,reload:load},b.hasAttribute('data-buy')?'buy':'import',b.dataset.buy);
     return;
   }
   if(b.hasAttribute('data-import'))openImport({event,userId:s.w.userId,api,detail,reload:load});
   if(b.hasAttribute('data-more-drinks')&&s.shop){
     const y=scrollY;s.shop.limit+=24;render();window.scrollTo(0,y);return;
   }
   if(b.hasAttribute('data-reset-drinks')&&s.shop){
     Object.assign(s.shop,{category:'',supplier:'',search:'',limit:24});query='';render();return;
   }
   if(b.hasAttribute('data-export')){
     b.disabled=true;b.textContent='Preparando Excel…';
     try{
       const filtered=s.w.drinks&&s.view==='inventario'?shop.filtered(s,s.w.products,s.shop.search):null;
       const report=b.closest('.cash-history')?{...s,filter:'saldo',period:'evento'}:s;
       await downloadReport(filtered?{...s,w:{...s.w,products:filtered}}:report);
     }
     finally{b.disabled=false;b.textContent='Exportar Excel';}
     return;
   }
   if(b.hasAttribute('data-alerts')){detail('<h2>Alertas de stock</h2>'+root.querySelector('.alerts').innerHTML.replace(/<h2[\s\S]*?<\/h2>/,''));}
 if(b.hasAttribute('data-profile'))detail('<h2>'+view.esc(view.personLabel(s.w.identity.name,s.w.userId))+'</h2><p>'+view.roles[s.w.event.role]+' · '+view.esc(s.w.event.name)+'</p>');
 if(b.dataset.mode){modes[b.dataset.mode]=b.textContent;render();}
 if(b.dataset.hide){const key=b.dataset.hide;if(hiddenSeries.has(key))hiddenSeries.delete(key);else hiddenSeries.add(key);render();root.querySelector('[data-hide="'+key+'"]')?.focus();}
 if(b.matches('.mobile-menu'))document.querySelector('.layout').classList.toggle('open');
 if(b.hasAttribute('data-cart')){
   if(portrait.matches)openOrder();
   else document.querySelector('.cart')?.scrollIntoView();
 }
 if(b.dataset.remove&&sheet.open&&!pending&&!busy){
   cart.delete(b.dataset.remove);
   sessionStorage.setItem(storage()+':draft',JSON.stringify([...cart]));
   render();
 }
 if(b.hasAttribute('data-next')&&sheet.open){closeOrder();return}
 if(b.id==='close-detail')dialog.close();
 if(b.hasAttribute('data-reload'))await load();
 if(b.hasAttribute('data-logout')){await api('/auth/logout','POST');signalAccountChange();leaveWorkspace();return;}
 if(b.dataset.op){
   const operation=s.w.operations.find(o=>o.id===b.dataset.op);
   if(!operation||s.w.cashier&&operation.operatorId!==s.w.userId)throw Error('Permiso insuficiente.');
   detail((operation.customer?'<p>Cliente · '+view.esc(operation.customer)+'</p>':'')+refundDetail(s,operation)+accountDetails(s,operation)+view.operation(s,operation)+(operation.saleId?ticketButton(operation.id):''));
 }
 if(b.dataset.ticket){
   const sale=s.w.operations.find(o=>o.id===b.dataset.ticket&&o.saleId);
   if(!sale||s.w.cashier&&sale.operatorId!==s.w.userId)throw new Error('Actualizá Ventas para descargar el ticket.');
   downloadTukiTicket({
     id:sale.saleId,name:s.w.event.name,currency:sale.currency,total:sale.total,
     operator:s.w.drinks?.live?view.personLabel(sale.operator,sale.operatorId):sale.operator,customer:sale.customer,
     date:new Date(sale.at).toLocaleString('es-UY',{timeZone:'America/Montevideo'}),
     method:sale.payments.map(p=>p.method==='CASH'?'Efectivo':p.method).join(', '),
     items:sale.items.map(item=>({...item,qty:view.n(item.quantity)}))
   });
 }
 if(b.dataset.product)detail(view.productDetail(s,s.w.products.find(p=>p.id===b.dataset.product)));
 if((b.dataset.add||b.dataset.minus)&&!pending&&!busy){const id=b.dataset.add||b.dataset.minus,p=s.w.products.find(x=>x.id===id),q=Math.min(Math.floor(Number(p.quantity)),(cart.get(id)||0)+(b.dataset.add?1:-1));if(q>0)cart.set(id,q);else cart.delete(id);sessionStorage.setItem(storage()+':draft',JSON.stringify([...cart]));render();}
 if(b.hasAttribute('data-next')){localStorage.removeItem(storage());receipt=null;cart.clear();await load();}
 if(b.hasAttribute('data-pay')&&!busy){busy=true;
 try{if(!pending){const a=s.w.accounts.find(x=>x.currency===s.w.event.currency);pending={key:crypto.randomUUID(),body:{accountId:a.id,...shiftBody(s.w,a.id),currency:a.currency,...(s.w.drinks&&s.shop.customer?{testCustomer:s.shop.customer}:{}),amount:posTotals(s.w.products,cart).total,items:[...cart].map(([productId,q])=>({productId,quantity:String(q)}))}};}

 localStorage.setItem(storage(),JSON.stringify({pending}));render();
 receipt=await api('/events/'+event+'/sales/cash','POST',pending.body,pending.key);localStorage.setItem(storage(),JSON.stringify({receipt}));pending=null;cart.clear();sessionStorage.removeItem(storage()+':draft');sessionStorage.removeItem(storage()+':buyer');if(s.shop)s.shop.customer='';notify('');await load();
 }catch(err){
   if(err.status===409){localStorage.removeItem(storage());pending=null;await load();}
   notify(!err.status||err.status>=500?'No recibimos la confirmación. Usá «Recuperar confirmación» para consultar el mismo cobro.':err.message);
 }finally{busy=false;render();if(sheet.open&&!portrait.matches)closeOrder()}}
 }catch(err){notify(err.message);}
});
document.addEventListener('change',e=>{if(['period','banner-period'].includes(e.target.id)){url.searchParams.set('periodo',e.target.value);url.searchParams.delete('filtro');location.href=url.href;}});
document.addEventListener('change',e=>{
 if(!s.w?.drinks)return;
 if(e.target.id==='operator-filter'){
   s.responsible=e.target.value;
   if(s.responsible)url.searchParams.set('responsable',s.responsible);
   else url.searchParams.delete('responsable');
   history.replaceState(null,'',url.href);
   render();root.querySelector('#operator-filter')?.focus({preventScroll:true});return;
 }
 if(e.target.id==='shift-account'){s.cashAccount=e.target.value;render();return;}
 if(e.target.id==='drink-client'&&!busy&&!pending){
   s.shop.customer=e.target.value;sessionStorage.setItem(storage()+':buyer',s.shop.customer);
 }else if(['category','supplier'].includes(e.target.dataset.facet)){
   s.shop[e.target.dataset.facet]=e.target.value;s.shop.limit=24;render();
 }
});
document.addEventListener('input',e=>{
 const id=e.target.id;
 if(id==='refund-search'){filterSales(e.target.value);return;}
 if(id!=='search'&&id!=='drink-search')return;
 const value=e.target.value,caret=e.target.selectionStart;
 if(id==='search')query=value;else s.shop.search=value;
 if(s.shop)s.shop.limit=24;
 render();
 const field=document.getElementById(id);
 field.focus({preventScroll:true});field.setSelectionRange(caret,caret);
});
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
 e.preventDefault();const form=e.target,body=Object.fromEntries(new FormData(form));const submit=form.querySelector('button[type=submit],button:not([type])');if(submit.disabled)return;submit.disabled=true;
 try{if(form.id==='login'){
   if(activation){
     if(body.password!==body.confirm)throw Error('Las contraseñas no coinciden.');
     const result=await api(teamActivation?'/auth/team-activate':'/auth/activate','POST',{token:activation,password:body.password});
     if(teamActivation)body.email=result.email;
     activation=null;
     form.remove();renderLogin();
     root.querySelector('#login [name=email]').value=body.email;
   }
   await api('/auth/login','POST',{email:body.email,password:body.password});
   signalAccountChange();await load();
   if(teamActivation&&signedIn)notify('Cuenta activada. Tu usuario es '+body.email+'.');
 }
 if(form.id==='team-action')await saveTeam({s,form,body,api,detail,reload:load,notify,dialog});
 if(form.id==='access'){await api('/admin/events/'+event+'/access','PUT',body);await load();notify('Acceso guardado');}
 if(form.id==='newuser'){await api('/admin/users','POST',body);form.reset();notify('Usuario creado. Asignale acceso al evento.');}
 if(form.id==='restock')await submitRestock(form,body);
 }catch(err){notify(err.message);}finally{submit.disabled=false;}
});
if(!event||activation)renderLogin();
if(!purchaseTrial&&!activation)await load();
const hasDashboard=()=>s.w&&s.view==='resumen'&&view.canOpen(s.w,'resumen')&&!leaving;
refreshStockAlertThreshold().then(()=>{if(hasDashboard()&&!dialog.open)render();});
setInterval(()=>{if(!document.hidden&&hasDashboard()&&!dialog.open&&!busy&&!root.querySelector('.pool-pos :focus'))load();},10000);
