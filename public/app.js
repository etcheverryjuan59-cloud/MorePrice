import * as view from './views.js';
import {refreshStockAlertThreshold} from './stock-alerts.js';
const root=document.querySelector('#app'), dialog=document.querySelector('#detail');
const url=new URL(location.href);
const s={period:url.searchParams.get('periodo')||'evento',view:url.searchParams.get('vista')||'resumen',filter:url.searchParams.get('filtro')||'',w:null};
const event=url.searchParams.get('evento'), cart=new Map();
let busy=false, pending, receipt, query='';
async function api(path,method='GET',body,key){
 const r=await fetch(path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(data.error||'Error de conexión'),{status:r.status});
 return data;
}
const storage=()=> 'mp-sale:'+s.w.userId+':'+event;
function photo(name){
 const index=['gin tonic','fernet con cola','aperol spritz','cerveza rubia','limonada','agua mineral'].indexOf(name.toLowerCase());
 return index<0?'':'<span aria-hidden="true" class="photo drink" style="background-position:'+(index%3)*50+'% '+Math.floor(index/3)*100+'%"></span>';
}
function order(){
 const w=s.w, a=w.accounts.find(x=>x.currency===w.event.currency);
 if(receipt)return '<section class="panel"><h2>Venta confirmada</h2><p>'+view.money(receipt.total,receipt.currency)+' · Efectivo</p><p class="ref">'+view.esc(receipt.operationId)+'</p><button class="primary" data-next>Nueva venta</button></section>';
 const products=w.products.filter(p=>p.currency===a?.currency),lines=products.filter(p=>cart.has(p.id));
 const amount=lines.reduce((t,p)=>t+Number(p.price)*cart.get(p.id),0);
 return '<div class="pos-grid"><section><label>Buscar producto<input id="search" value="'+view.esc(query)+'"></label><div class="products">'+products.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())).map(p=>'<button class="product" data-add="'+p.id+'" '+(pending||Number(p.quantity)<1?'disabled':'')+'>'+photo(p.name)+'<span class="body"><strong>'+view.esc(p.name)+'</strong>'+view.money(p.price,p.currency)+'<small>'+view.n(p.quantity)+' disponibles</small></span></button>').join('')+'</div></section><aside class="panel cart"><h2>Pedido actual</h2>'+lines.map(p=>'<div class="row">'+view.esc(p.name)+'<div class="qty"><button data-minus="'+p.id+'" '+(pending?'disabled':'')+'>−</button>'+cart.get(p.id)+'<button data-add="'+p.id+'" '+(pending?'disabled':'')+'>+</button></div></div>').join('')+'<p class="sum">'+view.money(pending?.body.amount||amount,a?.currency)+'</p><button class="primary" data-pay '+(busy||(!pending&&!lines.length)?'disabled':'')+'>'+(pending?'Recuperar confirmación':'Cobrar en efectivo')+'</button></aside></div><div class="mobile-total"><b>'+view.money(pending?.body.amount||amount,a?.currency)+'</b><button class="btn" data-cart>Ver pedido</button></div>';
}
function render(){
 const f={resumen:view.dashboard,venta:order,inventario:view.inventory,caja:view.ledger,movimientos:view.ledger,usuarios:view.users}[s.view]||view.dashboard;
 root.innerHTML=view.shell(s,(s.view==='venta'&&s.w.event.role==='VIEWER'||s.view==='usuarios'&&!(s.w.identity.platformAdmin&&s.w.event.role==='ADMIN'))?'<p>Permiso insuficiente.</p>':f(s));
}
async function load(){
 try{
 if(!event){root.innerHTML=view.picker((await api('/events')).events);return;}
 s.w=await api('/events/'+event+'/workspace');s.stale=false;
 const saved=JSON.parse(localStorage.getItem(storage())||'{}');pending=saved.pending;receipt=saved.receipt;
 if(pending)for(const i of pending.body.items)cart.set(i.productId,Number(i.quantity));
 render();
 }catch(e){if(e.status===401){s.w=null;root.innerHTML=view.login();}else if(s.w&&!e.status){s.stale=true;render();}else{root.innerHTML='<main class="loading">'+view.esc(e.message)+' <a href="/app">Mis eventos</a> <button data-reload>Reintentar</button></main>';}}
}
function notify(msg){document.querySelector('#notice').textContent=msg;}
function detail(html){document.querySelector('#detail-content').innerHTML=html;if(!dialog.open)dialog.showModal();}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
 if(b.matches('.mobile-menu'))document.querySelector('.layout').classList.toggle('open');
 if(b.hasAttribute('data-cart'))document.querySelector('.cart')?.scrollIntoView();
 if(b.id==='close-detail')dialog.close();
 if(b.hasAttribute('data-reload'))await load();
 if(b.hasAttribute('data-logout')){await api('/auth/logout','POST');location.href='/app';}
 if(b.dataset.op)detail(view.operation(s,s.w.operations.find(o=>o.id===b.dataset.op)));
 if(b.dataset.product)detail(view.productDetail(s,s.w.products.find(p=>p.id===b.dataset.product)));
 if((b.dataset.add||b.dataset.minus)&&!pending&&!busy){const id=b.dataset.add||b.dataset.minus,p=s.w.products.find(x=>x.id===id),q=Math.min(Math.floor(Number(p.quantity)),(cart.get(id)||0)+(b.dataset.add?1:-1));if(q>0)cart.set(id,q);else cart.delete(id);render();}
 if(b.hasAttribute('data-next')){localStorage.removeItem(storage());receipt=null;cart.clear();await load();}
 if(b.hasAttribute('data-pay')&&!busy){busy=true;
 try{if(!pending){const a=s.w.accounts.find(x=>x.currency===s.w.event.currency);pending={key:crypto.randomUUID(),body:{accountId:a.id,currency:a.currency,amount:[...cart].reduce((t,[id,q])=>t+Number(s.w.products.find(p=>p.id===id).price)*q,0).toFixed(4),items:[...cart].map(([productId,q])=>({productId,quantity:String(q)}))}};}
 localStorage.setItem(storage(),JSON.stringify({pending}));render();
 receipt=await api('/events/'+event+'/sales/cash','POST',pending.body,pending.key);localStorage.setItem(storage(),JSON.stringify({receipt}));pending=null;cart.clear();notify('');
 }catch(err){
   if(err.status===409){localStorage.removeItem(storage());pending=null;}
   notify(!err.status||err.status>=500?'No recibimos la confirmación. Usá «Recuperar confirmación» para consultar el mismo cobro.':err.message);
 }finally{busy=false;render();}}
 }catch(err){notify(err.message);}
});
document.addEventListener('change',e=>{if(e.target.id==='period'){url.searchParams.set('periodo',e.target.value);url.searchParams.delete('filtro');location.href=url.href;}});
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;render();const field=document.querySelector('#search');field.focus();field.setSelectionRange(query.length,query.length);}});
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target,body=Object.fromEntries(new FormData(form));const submit=form.querySelector('button');submit.disabled=true;
 try{if(form.id==='login'){await api('/auth/login','POST',body);await load();}
 if(form.id==='access'){await api('/admin/events/'+event+'/access','PUT',body);await load();notify('Acceso guardado');}
 if(form.id==='newuser'){await api('/admin/users','POST',body);form.reset();notify('Usuario creado. Asignale acceso al evento.');}
 if(form.id==='restock'){form.dataset.key ||= crypto.randomUUID();await api('/events/'+event+'/inventory/receipts','POST',{...body,productId:form.dataset.id},form.dataset.key);dialog.close();await load();notify('Reposición confirmada');}
 }catch(err){notify(err.message);}finally{submit.disabled=false;}
});
await load();
refreshStockAlertThreshold().then(()=>{if(s.w&&s.view==='resumen'&&!dialog.open)render();});
setInterval(()=>{if(!document.hidden&&s.w&&s.view==='resumen'&&!dialog.open)load();},10000);
