// La información adicional solo se muestra cuando la API identifica el evento de bebidas.
import './drinks.js';
import './drink-art.js';
import {esc,href,money,n} from '../views.js';
import {supplierStatement} from './payables.js';

const data=globalThis.TukiBebidas;
const bySku=new Map(data.products.map((p,i)=>[p.sku,{...p,order:i}]));
const normalize=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const matching=(str,q)=>normalize(q).split(' ').every(token=>normalize(str).includes(token));
const option=(id,label,value)=>'<option value="'+esc(id)+'" '+(id===value?'selected':'')+'>'+esc(label)+'</option>';
const vendor=(s,id)=>s.w.drinks?.suppliers.find(v=>v.id===id);
export const customer=(s,id)=>s.w.drinks?.customers.find(c=>c.id===id);
const link=(s,view,key,id)=>esc(href(s,view)+'&'+key+'='+encodeURIComponent(id));
export function imageFor(p,compact=false){
  if(!p.sample)return '';
  return '<img loading="lazy" decoding="async" class="'+(compact?'drink-thumb':'drink-image')+'" alt="" src="'+esc(globalThis.tukiDrinkArt({...p.sample,compact}))+'">';
}
export function prepare(s,url){
  if(!s.w.drinks)return;
  const w=s.w;
  s.supplierId=!w.cashier&&s.view==='cuentas'?url.searchParams.get('cuenta')||'':'';
  s.canSupply=!w.cashier&&w.event.status==='ACTIVE' && (w.event.role==='ADMIN'||(w.event.role==='OPERATOR'&&w.drinks.trial));
  s.canShift=s.canSupply || (w.event.status==='ACTIVE' && w.drinks.live && w.event.role==='OPERATOR');
  for(const p of w.products){
    p.sample=(!w.drinks.live&&bySku.get(p.sku))||{name:p.name,brand:'Tuki',variant:p.name,category:'Importados',shape:'pet'};
    if(w.cashier)continue;
    const recent=w.operations.find(o=>o.purchase?.items.some(i=>i.productId===p.id));
    if(recent){
      p.lastCost=recent.purchase.items.find(i=>i.productId===p.id).unitCost;
      p.lastSupplier=w.drinks.suppliers.find(v=>v.supplierId===recent.purchase.supplierId)?.id;
    }
  }
  w.products.sort((a,b)=>(a.sample?.order??Infinity)-(b.sample?.order??Infinity));
  if(w.cashier){
    s.shop??={category:'',supplier:'',limit:24,search:'',customer:''};
    return;
  }
  for(const o of w.operations)if(o.testCustomer)o.customer=customer(s,o.testCustomer)?.name;
  if(!s.shop){
    const selected=customer(s,url.searchParams.get('cliente'));
    s.shop={category:'',supplier:vendor(s,url.searchParams.get('proveedor'))?.id||'',limit:24,search:'',customer:selected?.id||''};
  }
}
export function filtered(s,products,q){
  const {supplier,category}=s.shop;
  return products.filter(p=>(!supplier||p.sample?.supplierId===supplier||p.lastSupplier===supplier)&&(!category||category===p.sample?.category)
    &&(!q||matching([p.name,p.sku,p.sample?.category,vendor(s,p.sample?.supplierId)?.name].join(' '),q)));
}
export function filters(s,count){
  if(s.w.cashier)return '<div class="drink-count"><span>'+count+' '+(count===1?'presentación':'presentaciones')+' · UYU</span></div>';
  const categories=[...new Set(s.w.products.map(p=>p.sample?.category).filter(Boolean))];
  return `<div class="drink-filters">
    <select data-facet="category" aria-label="Categoría">${option('','Categoría',s.shop.category)}${categories.map(c=>option(c,c,s.shop.category)).join('')}</select>
    <select data-facet="supplier" aria-label="Proveedor">${option('','Proveedor',s.shop.supplier)}${s.w.drinks.suppliers.map(v=>option(v.id,v.name,s.shop.supplier)).join('')}</select>
  </div><div class="drink-count"><span>${count} ${count===1?'presentación':'presentaciones'} · UYU</span>${s.shop.supplier||s.shop.category||s.shop.search?'<button class="linkbtn" data-reset-drinks>Quitar filtros</button>':s.w.drinks.live?'':'<span>Precios de prueba</span>'}</div>`;
}
export function more(s,count){
  if(s.w.drinks.live&&!s.w.products.length){
    const next=s.canSupply?(s.view==='inventario'?'Usá «Importar productos» para cargar tu catálogo y las existencias iniciales.':
      '<a class="btn" href="'+esc(href(s,'inventario'))+'">Ir a Productos</a>'):'';
    return '<p class="drink-empty">Todavía no hay productos. '+next+'</p>';
  }
  if(!count)return '<p class="drink-empty">No hay bebidas con esos filtros. <button class="linkbtn" data-reset-drinks>Ver todas</button></p>';
  return count>s.shop.limit?'<button class="btn drink-more" data-more-drinks>Ver '+Math.min(count-s.shop.limit,24)+' más</button>':'';
}
export function selectCustomer(s,locked){
  if(s.w.cashier)return '';
  return '<label class="drink-client">Cliente<select aria-label="Cliente del pedido" id="drink-client" '+(locked?'disabled':'')+'>'+
    option('','Consumidor final',s.shop.customer)+s.w.drinks.customers.map(c=>option(c.id,c.name,s.shop.customer)).join('')+'</select></label>';
}
export function directories(s){
  if(!s.w.drinks)return '<p>Sección disponible en la prueba de bebidas.</p>';
  const clients=s.view==='clientes';
  const rows=clients?s.w.drinks.customers:s.w.drinks.suppliers;
  const cards=rows.map(row=>{
    const person=s.w.drinks.live?null:clients?data.customers.find(c=>c.id===row.id):data.suppliers.find(v=>v.id===row.id);
    const catalog=clients?[]:s.w.products.filter(p=>p.sample?.supplierId===row.id||p.lastSupplier===row.id);
    const purchases=clients?s.w.operations.filter(o=>o.saleId&&o.testCustomer===row.id):[];
    const label=clients?person?.type:person?.days;
    const tokens=[row.name,row.email,row.city,row.contact,row.phone,label,row.id,...catalog.map(p=>p.name)].join(' ');
    if(!matching(tokens,s.shop.search))return '';
    const tickets=new Set(purchases.map(o=>o.saleId));
    const returned=clients?s.w.operations.reduce((total,o)=>total+(o.refund&&tickets.has(o.refund.saleId)?Number(o.refund.amount):0),0):0;
    const revenue=purchases.reduce((sum,o)=>sum+Number(o.total),0)-returned;
    const caption=clients?purchases.length+' '+(purchases.length===1?'compra':'compras')+' · '+money(revenue,s.w.event.currency):catalog.length+' presentaciones';
    const badge=clients||!catalog.length?'<span class="drink-avatar">'+esc(row.name.split(' ').slice(0,2).map(x=>x[0]).join(''))+'</span>':
      '<div class="drink-samples">'+catalog.slice(0,4).map(p=>imageFor(p,true)).join('')+'</div>';
    const action=clients?(s.w.event.role==='VIEWER'?'':'<a class="btn" href="'+link(s,'venta','cliente',row.id)+'">Vender a este cliente</a>'):
      '<a class="btn" href="'+link(s,'inventario','proveedor',row.id)+'">Ver catálogo</a>'+
      (s.canSupply?'<button class="primary" data-buy="'+esc(row.supplierId)+'">Comprar</button>':'');
    const detail=clients&&purchases.length?'<button class="linkbtn" data-op="'+esc(purchases[0].id)+'">Última compra</button>':'';
    return `<article class="panel drink-person">${badge}<h2>${esc(row.name)}</h2>
      ${[[clients?label:row.contact,row.city],[row.email,row.phone]].map(group=>group.filter(Boolean).map(esc).join(' · ')).filter(Boolean).map(line=>'<p>'+line+'</p>').join('')}
      ${!clients&&label?'<small>Reparto · '+esc(label)+'</small>':''}
      <strong>${caption}</strong>
      ${clients?'':'<button class="linkbtn" data-statement="'+esc(row.supplierId)+'">Cuenta corriente · '+money(supplierStatement(s.w,row.supplierId).balance)+'</button>'}
      <div>${action}${detail}</div></article>`;
  }).filter(Boolean);
  const title=clients?'clientes':'proveedores';
  const create=!clients&&s.w.drinks.live&&s.canSupply?'<div class="inbound-actions"><button class="primary" data-buy="new-supplier">+ Nuevo proveedor</button></div>':'';
  const empty=!rows.length?'Todavía no hay '+title+' registrados.':'Sin resultados para esta búsqueda.';
  return `<div class="drink-directory">${create}<input type="search" id="drink-search" aria-label="Buscar ${title}" placeholder="${clients?'Buscar por nombre, correo o ciudad':'Buscar por proveedor, bebida o ciudad'}" value="${esc(s.shop.search)}">
    <small>${cards.length} de ${rows.length} ${title}${s.w.drinks.live?'':' · Datos ficticios'}</small>
    <div class="drink-grid">${cards.join('')||'<p>'+empty+'</p>'}</div></div>`;
}
export function inventory(s,stockFormLink){
  const rows=filtered(s,s.w.products,s.shop.search);
  const body=rows.slice(0,s.shop.limit).map(p=>`<article class="panel drink-entry">
    ${imageFor(p,true)}<div><strong>${esc(p.name)}</strong>
    <small>${esc(p.sku)} · ${esc(vendor(s,p.lastSupplier||p.sample?.supplierId)?.name||'Importado')}</small>
    <span>Venta <b>${money(p.price,p.currency)}</b>${p.lastCost?' · Último costo '+money(p.lastCost,p.currency):p.sample?.cost?' · Costo '+money(p.sample.cost,p.currency):''}</span>
    <div class="drink-stock"><b>${n(p.quantity)} ud.</b>${stockFormLink(p)}</div></div>
  </article>`).join('');
  return `<div class="drink-directory"><div class="report-actions">
    ${s.canSupply?'<button class="primary" data-load-products>Importar productos</button>':''}
    <button class="btn" data-export ${!rows.length||s.stale?'disabled':''}>Exportar Excel</button></div>
    <input id="drink-search" type="search" aria-label="Buscar en productos" placeholder="Buscar bebida, proveedor o código" value="${esc(s.shop.search)}">
    ${filters(s,rows.length)}<div class="drink-grid">${body}</div>${more(s,rows.length)}</div>`;
}
