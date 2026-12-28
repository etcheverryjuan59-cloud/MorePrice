import {icon,brand} from './icons.js';
import {getStockAlertThreshold} from './stock-alerts.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = new Intl.NumberFormat('es-UY',{maximumFractionDigits:4});
export const n = x=>number.format(Number(x));
export const money = (x,c='UYU')=>esc(c)+' '+n(x);
const zone = 'America/Montevideo';
export const date = x => x ? new Date(x).toLocaleDateString('es-UY',{day:'2-digit',month:'short',year:'numeric',timeZone:zone}) : 'Sin fecha';
const time = x => new Date(x).toLocaleTimeString('es-UY',{hour:'2-digit',minute:'2-digit',timeZone:zone});
const day = x => new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
export const roles = {ADMIN:'Administración',OPERATOR:'Cajero',VIEWER:'Solo lectura'};
const states = {ACTIVE:'En curso',DRAFT:'Borrador',CLOSED:'Cerrado',CANCELLED:'Cancelado'};
const labels = {resumen:'Dashboard',venta:'Punto de venta',inventario:'Productos',caja:'Caja',ventas:'Ventas',movimientos:'Movimientos',usuarios:'Usuarios',proveedores:'Proveedores',compras:'Compras',cuentas:'Cuentas corrientes',clientes:'Clientes'};
const icons = {resumen:'dashboard',venta:'pos',inventario:'box',caja:'wallet',ventas:'receipt',movimientos:'list',usuarios:'team',proveedores:'bag',compras:'box',cuentas:'wallet',clientes:'user'};
export const personLabel=(name,id)=>id?name+' · #'+id.slice(-8).toUpperCase():name;
const kinds = {SALE_RETURN:'Devolución',SALE_VOID:'Anulación',CASH_OPEN:'Apertura de turno',CASH_CLOSE:'Cierre de turno',CASH_IN:'Ingreso de caja',CASH_OUT:'Retiro de caja',SALE:'Venta en efectivo',OPENING_STOCK:'Carga inicial',STOCK_RECEIPT:'Reposición',PURCHASE:'Compra a proveedor',SUPPLIER_PAYMENT:'Pago a proveedor',STOCK_IMPORT:'Importación de productos'};
const methods = {CASH:'Efectivo',DEBIT:'Débito',CREDIT:'Crédito',QR:'QR',TRANSFER:'Transferencia',OTHER:'Otro'};
const empty = msg=>'<p class="empty">'+msg+'</p>';
const header = (title,sub='',actions='')=>'<div class="panel-head"><div><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':'')+'</div></div>'+actions;
const reportActions = (s,hasRows,extra='')=>s.w.cashier?'':'<div class="report-actions">'+extra+'<button type="button" class="btn" data-export '+(!hasRows||s.stale?'disabled':'')+'>Exportar Excel</button></div>';
export const periodOps = s => s.w.operations.filter(o => s.period!=='hoy' || day(o.at)===day(Date.now()));
export const href = (s,view,filter='') => '/app?'+new URLSearchParams({evento:s.w.event.id,vista:view,periodo:s.period,...(filter?{filtro:filter}:{})});
const nav = (s,v,text,cls='btn',filter='')=>'<a data-nav class="'+cls+'" href="'+esc(href(s,v,filter))+'">'+text+'</a>';
const operationRow = o=>'<button class="row" data-op="'+o.id+'"><span class="symbol">'+icon(o.saleId?'receipt':'box')+'</span><span class="info"><strong>'+esc(kinds[o.type]||o.type)+'</strong><small>'+esc(o.operator)+' · '+time(o.at)+'</small></span><b>'+(o.saleId?money(o.total,o.currency):o.purchase?money(o.purchase.total):o.supplierPayment?money(o.supplierPayment.amount):'')+'</b>'+icon('chevron')+'</button>';
const table = (head,rows)=>'<div class="scroller"><table data-fields><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const opButton = o=>'<button class="linkbtn" data-op="'+o.id+'">Ver detalle</button>';
const section = (title,rows)=>'<h3>'+title+'</h3>'+rows;
export function login(error=''){
  return '<main class="tuki-access"><header>'+brand+'<button type="button" data-theme aria-label="Cambiar apariencia">☀ / ☾</button></header><div class="access-columns"><div class="scene" role="img" aria-label="Cinco cubos verdes conectados"><div class="tilt"><div class="model"></div></div></div><form id="login" class="form"><h1>Iniciar sesión</h1><p>Ingresá para acceder a tu panel.</p><label>Usuario o correo electrónico<input name="email" type="text" autocapitalize="none" spellcheck="false" autocomplete="username" required></label><label>Contraseña<span class="password-wrap"><input name="password" type="password" autocomplete="current-password" required><button type="button" data-password>Mostrar</button></span></label>'+(error?'<p role="alert">'+esc(error)+'</p>':'')+'<button type="submit" class="primary">Iniciar sesión</button><a class="demo-entry" href="/tuki/index.html#entrar">Entrar a la demo sin contraseña</a></form></div></main>';
}
export function picker(events){
  return '<main class="picker"><div class="between">'+brand+'<button data-theme class="btn" aria-label="Cambiar apariencia">☀ / ☾</button><button data-logout class="btn">'+icon('exit')+'Salir</button></div><div class="intro"><div><h1>Mis eventos</h1><p class="sub">Elegí el evento en el que vas a trabajar.</p></div></div><div class="event-grid">'+(events.map(e=>'<a class="event-card" href="/app?evento='+e.id+'&vista='+(e.role==='OPERATOR'?'venta':'resumen')+'"><div class="between">'+icon('calendar')+'<span class="pill">'+esc(states[e.status])+'</span></div><h2>'+esc(e.name)+'</h2><small>'+date(e.startsAt)+' · '+esc(roles[e.role])+'</small><b>Abrir evento</b></a>').join('')||empty('Todavía no tenés eventos asignados.'))+'</div><button data-reload class="linkbtn section-spacer">'+icon('refresh')+'Actualizar eventos</button></main>';
}
const cashierLabels={venta:'Punto de venta',ventas:'Mis ventas',caja:'Mi caja'};
export function canOpen(w,v){
 if(w.cashier)return Object.hasOwn(cashierLabels,v);
 if(!Object.hasOwn(labels,v))return false;
 if(v==='usuarios')return w.identity.platformAdmin&&w.event.role==='ADMIN';
 if(v==='venta')return w.event.role!=='VIEWER';
 return !!w.drinks||!['clientes','proveedores','compras','cuentas'].includes(v);
}
export function shell(s,body){
 const {event,identity,cashier}=s.w;
 const titles=cashier?cashierLabels:labels;
 const allowed=canOpen(s.w,s.view);
 const available=Object.keys(titles).filter(v=>canOpen(s.w,v));
 const links=available.map(v=>nav(s,v,icon(icons[v])+titles[v],s.view===v?'active':'')).join('');
 const pos=s.view!=='venta'&&event.role!=='VIEWER'?nav(s,'venta',icon('pos')+'Abrir punto de venta','primary'):'';
 const period=allowed&&!(s.view==='caja'&&s.w.drinks?.shifts)&&['resumen','movimientos','ventas','caja','compras'].includes(s.view)?'<select id="period" aria-label="Período"><option value="evento">'+(cashier?'Todas mis ventas':'Todo el evento')+'</option><option value="hoy" '+(s.period==='hoy'?'selected':'')+'>Hoy</option></select>':'';
 return `<div class="layout live${s.w.drinks?' drinks-test':''}"><aside class="rail">${brand}<a class="event-switch" href="/app">${icon('calendar')}Mis eventos</a>${s.w.drinks?.live?`<button class="team-self" data-profile><strong>${esc(identity.name)}</strong><small>${identity.platformAdmin?'Titular':roles[event.role]} · #${s.w.userId.slice(-8).toUpperCase()}</small></button>`:''}<nav aria-label="Módulos">${links}</nav><footer><svg aria-hidden="true" width="64" height="38" viewBox="0 0 78 43"><path fill="#078846" d="m2 37 9-12 13-3-9 13zM26 32l13-19 13-3-13 19z"/><path fill="currentColor" d="m50 26 16-23 12-3-16 23z"/></svg></footer></aside>
 <section class="stage"><header class="topbar"><div class="crumb"><button class="mobile-menu" aria-label="Abrir navegación">${icon('menu')}</button><a href="/app">${cashier?'Mis eventos':'Panel de control'}</a>${icon('chevron')}<b>${esc(event.name)}</b></div><div class="actions"><span class="operator">${esc(identity.name)}</span><button data-theme class="btn" aria-label="Cambiar apariencia">☀ / ☾</button><button class="btn" data-logout aria-label="Cerrar sesión">${icon('exit')}</button></div></header>
 <div class="live-banner"><h1>${esc(allowed?titles[s.view]:'Acceso restringido')}</h1></div><main class="content"><div class="live-tools">${period}${pos}</div>${s.stale?'<p class="warning" role="alert">Conexión interrumpida. <button class="linkbtn" data-reload>Reintentar</button></p>':''}${body}</main></section></div>`;
}
const hourOfDay=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:zone});
const shortAmount=new Intl.NumberFormat('es-UY',{notation:'compact',maximumFractionDigits:1});
function graph(ops,cur){
 const hours=Array(24).fill(0);
 for(const o of ops) if(o.saleId&&o.currency===cur) hours[Number(hourOfDay.format(new Date(o.at)))]+=Number(o.total);
 if(globalThis.matchMedia?.('(max-width:640px) and (orientation:portrait)').matches){
   const peak=Math.max(...hours), max=peak||1;
   const x=i=>66+i*11, y=v=>111-v/max*95;
   const points=hours.map((v,i)=>x(i)+','+y(v)).join(' ');
   const label=v=>v>=10000?shortAmount.format(v):n(Number(v.toFixed(2)));
   const grid=[0,.5,1].map(f=>`<line x1="66" x2="319" y1="${y(f*max)}" y2="${y(f*max)}" stroke="currentColor" opacity=".18" stroke-dasharray="3 4"/><text x="58" y="${y(f*max)+5}" text-anchor="end">${esc(label(f*max))}</text>`).join('');
   const ticks=[0,6,12,18,23].map(i=>`<text x="${x(i)}" y="136" text-anchor="middle">${String(i).padStart(2,'0')} h</text>`).join('');
   const dots=hours.map((v,i)=>v>0?`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="currentColor"><title>${i} h · ${money(v,cur)}</title></circle>`:'').join('');
   const description=peak?'Máximo de '+money(peak,cur)+' a las '+hours.indexOf(peak)+' h':'Sin ventas';
   return `<svg role="img" class="chart hourly-mobile" aria-label="Ventas por hora. ${description}" viewBox="0 0 340 144">
     ${grid}${ticks}<polygon points="66,111 ${points} 319,111" fill="currentColor" opacity=".12"/>
     <polyline fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" points="${points}"/>${dots}
   </svg>`;
 }
 const max=Math.max(1,...hours), x=i=>43+i*21.5, y=v=>137-v/max*112;
 const pts=hours.map((v,i)=>x(i)+','+y(v)).join(' ');
 const grid=[0,.5,1].map(f=>'<line x1="42" x2="538" y1="'+y(f*max)+'" y2="'+y(f*max)+'" stroke="#dce5d9" stroke-dasharray="4 4"/><text x="36" y="'+(y(f*max)+4)+'" text-anchor="end">'+n(f*max)+'</text>').join('');
 return '<svg class="chart" role="img" aria-label="Ventas confirmadas por hora en '+esc(cur)+'" viewBox="0 0 560 166">'+grid+'<polygon points="43,137 '+pts+' 537.5,137" fill="#dfead8" opacity=".7"/><polyline fill="none" stroke="#4d794e" stroke-width="3" points="'+pts+'"/>'+[0,4,8,12,16,20,23].map(i=>'<text x="'+x(i)+'" y="160" text-anchor="middle">'+String(i).padStart(2,'0')+' h</text>').join('')+'</svg>';
}
export function dashboard(s){
 const w=s.w,cur=w.event.currency,ops=periodOps(s),sales=ops.filter(o=>o.saleId&&o.currency===cur), payments=ops.flatMap(o=>o.payments).filter(p=>p.currency===cur);
 const sum=(rows,k)=>rows.reduce((a,r)=>a+Number(r[k]),0);
 const refunds=ops.filter(o=>o.refund).reduce((a,o)=>a+Number(o.refund.amount),0);
 const salesMetric=w.drinks?.shifts?['Ventas netas',sum(sales,'total')-refunds,'Brutas '+money(sum(sales,'total'),cur)+' · Reintegros '+money(refunds,cur),'ventas','']:
   ['Ventas confirmadas',sum(sales,'total'),sales.length+(sales.length===1?' venta del período':' ventas del período'),'movimientos','ventas'];
 const byMethod=new Map(); for(const p of payments)byMethod.set(p.method,(byMethod.get(p.method)||0)+Number(p.amount));
 const collected=[...byMethod].map(([k,v])=>(methods[k]||esc(k))+' '+money(v,cur)).join(' · ')||'Efectivo';
 const available=w.accounts.filter(a=>a.currency===cur), metric=(title,i,value,sub,v,f)=>'<a data-nav class="metric" style="text-decoration:none" href="'+esc(href(s,v,f))+'"><span class="meta">'+title+icon(i)+'</span><span class="number"><em>'+esc(cur)+'</em>'+n(value)+'</span><small>'+sub+'</small></a>';
 const top=new Map(); for(const o of sales)for(const l of o.items){const prev=top.get(l.id)||{id:l.id,name:l.name,q:0};prev.q+=Number(l.quantity);top.set(l.id,prev);}
 const ranked=[...top.values()].sort((a,b)=>b.q-a.q);
 const threshold=getStockAlertThreshold(),alerts=w.products.filter(p=>Number(p.quantity)<=threshold);
 const activity=ops.slice(0,4).map(operationRow).join('')||empty('Sin movimientos en este período.');
 return '<div class="cards">'+metric(salesMetric[0],'trend',...salesMetric.slice(1))+metric(w.drinks?.shifts?'Cobros brutos':'Cobros confirmados','receipt',sum(payments,'amount'),collected,'movimientos','cobros')+metric('Saldo de caja','wallet',sum(available,'balance'),'Efectivo actual · '+available.length+(available.length===1?' caja':' cajas'),'caja','saldo')+'</div><div class="columns"><div class="stack"><section class="panel">'+header(w.drinks?.shifts?'Ventas brutas por hora':'Ventas por hora','Importe confirmado en '+cur+' · hora local')+nav(s,'movimientos',graph(ops,cur),'chart-link','ventas')+'</section><section class="panel">'+header('Productos más vendidos',w.drinks?.shifts?'Unidades antes de devoluciones y anulaciones':'Unidades vendidas en el período')+(ranked.slice(0,6).map(p=>'<a data-nav class="rank" href="'+esc(href(s,'movimientos','producto-'+p.id))+'"><span class="between"><strong>'+esc(p.name)+'</strong><b>'+n(p.q)+' ud.</b></span><span class="barTrack"><i style="width:'+p.q/ranked[0].q*100+'%"></i></span></a>').join('')||empty('La primera venta aparecerá acá.'))+'</section></div><div class="stack side"><section class="panel">'+header('Requiere atención',alerts.length?'Productos con '+threshold+' unidades o menos':'Inventario al día')+(alerts.map(p=>'<button class="row" data-product="'+p.id+'"><span class="symbol amber">'+icon('alert')+'</span><span class="info"><strong>'+esc(p.name)+'</strong><small>Stock '+(Number(p.quantity)===0?'agotado':'bajo')+' · '+n(p.quantity)+' ud.</small></span>'+icon('chevron')+'</button>').join('')||empty('Sin alertas de existencias.'))+'</section><section class="panel recent">'+header('Últimos movimientos')+activity+nav(s,'movimientos','Ver historial','linkbtn')+'</section></div></div><div class="mobile-nav section-spacer">'+nav(s,'movimientos','Ver últimos movimientos','btn')+'</div>';
}
function purchaseDetails(o){
 const p=o.purchase;
 if(!p)return '';
 return section(esc(p.supplierName)+' · '+money(p.total),
   '<p>'+esc(methods[p.payment])+(p.payment==='TRANSFER'?' · Sin salida de efectivo':'')+'</p>'+
   table(['Producto','Cantidad','Costo unitario','Importe'],p.items.map(item=>
    '<tr><td>'+esc(o.stock.find(m=>m.id===item.productId)?.name)+'</td><td>'+n(item.quantity)+'</td><td>'+
    money(item.unitCost)+'</td><td>'+money(item.total)+'</td></tr>')));
}
export function operation(s,o){
 const text=o.saleId?'Venta confirmada':kinds[o.type]||o.type;
 return '<p class="eyebrow">'+esc(s.w.event.name)+'</p><h2>'+esc(text)+'</h2><p>'+esc(personLabel(o.operator,o.operatorId))+' · '+date(o.at)+' · '+time(o.at)+'</p><p class="ref">'+esc(o.id)+'</p><p>'+esc(o.reason)+'</p>'+purchaseDetails(o)+(o.saleId?section('Venta · '+money(o.total,o.currency),table(['Producto','Cantidad','Precio','Importe'],o.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+n(i.quantity)+'</td><td>'+n(i.price)+'</td><td>'+n(i.amount)+'</td></tr>'))):'')+(o.payments.length?section('Cobros',o.payments.map(p=>'<p>'+esc(methods[p.method]||p.method)+' · '+money(p.amount,p.currency)+' · Confirmado</p><p class="ref">'+esc(p.id)+'</p>').join('')):'')+(o.stock.length?section('Movimiento de stock',table(['Producto','Anterior','Cambio','Posterior'],o.stock.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+n(m.before)+'</td><td>'+n(m.delta)+'</td><td>'+n(m.after)+'</td></tr>'))):'')+(o.cash.length?section('Movimiento de caja',table(['Cuenta','Anterior','Cambio','Posterior'],o.cash.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+money(m.before,m.currency)+'</td><td>'+money(m.delta,m.currency)+'</td><td>'+money(m.after,m.currency)+'</td></tr>'))):'');
}
export function inventory(s){
 const actions=reportActions(s,s.w.products.length,s.w.event.role==='ADMIN'?'<button class="btn" data-import>Importar archivo</button>':'');
 return '<section class="panel">'+header('Existencias del evento','',actions)+table(['Producto','Stock actual','Precio','Historial'],s.w.products.map(p=>'<tr><td><strong>'+esc(p.name)+'</strong>'+(p.sku?'<br><small>'+esc(p.sku)+'</small>':'')+'</td><td>'+n(p.quantity)+' ud.</td><td>'+money(p.price,p.currency)+'</td><td><button class="linkbtn" data-product="'+p.id+'">'+(s.w.event.role==='ADMIN' && s.stockReceipts[p.id]?'Recuperar reposición':'Ver producto')+'</button></td></tr>'))+'</section>';
}
function stockForm(productId, request) {
 const locked = request ? ' readonly' : '';
 return '<form id="restock" data-id="'+productId+'" class="form section-spacer"><h3>Registrar reposición</h3>'+
   '<label>Unidades<input name="quantity" type="number" min="0.001" step="0.001" value="'+esc(request?.body.quantity)+'"'+locked+' required></label>'+
   '<label>Motivo<input name="reason" maxlength="250" value="'+esc(request?.body.reason)+'"'+locked+' required></label>'+
   '<p role="status">'+(request?'Hay una reposición pendiente de confirmación. Podés recuperar su comprobante.':'')+'</p>'+
   '<button class="btn">'+(request?'Recuperar confirmación':'Confirmar reposición')+'</button></form>';
}
export function productDetail(s,p){
 const rows=s.w.operations.flatMap(o=>o.stock.filter(m=>m.id===p.id).map(m=>({o,m}))).sort((a,b)=>Number(b.m.sequence)-Number(a.m.sequence));
 return '<p class="eyebrow">Inventario actual</p><h2>'+esc(p.name)+'</h2><p>'+n(p.quantity)+' unidades · '+money(p.price,p.currency)+'</p>'+section('Historial completo',table(['Operación','Antes','Cambio','Después',''],rows.map(({o,m})=>'<tr><td>'+esc(kinds[o.type]||o.type)+'</td><td>'+n(m.before)+'</td><td>'+n(m.delta)+'</td><td>'+n(m.after)+'</td><td>'+opButton(o)+'</td></tr>')))+(s.w.event.role==='ADMIN'?stockForm(p.id,s.stockReceipts[p.id]):'');
}
export function ledgerOperations(s){
 if(s.view==='movimientos'&&s.responsible){
   return ledgerOperations({...s,responsible:''}).filter(o=>o.operatorId===s.responsible);
 }
 const isCash=s.view==='caja',full=isCash&&s.filter==='saldo';
 return (full?s.w.operations:periodOps(s)).filter(o=>isCash?o.cash.some(m=>m.type==='CASH'):(s.view==='ventas'||s.filter==='ventas')?o.saleId&&o.currency===s.w.event.currency:s.filter==='cobros'?o.payments.some(p=>p.currency===s.w.event.currency):s.filter.startsWith('producto-')?o.items.some(i=>i.id===s.filter.slice(9)):true);
}
export function ledger(s){
 const isCash=s.view==='caja',full=isCash&&s.filter==='saldo';
 const ops=ledgerOperations(s);
 const actors=new Map((s.view==='movimientos'&&s.w.drinks?.live?s.w.operations:[]).filter(o=>o.operatorId).map(o=>[o.operatorId,personLabel(o.operator,o.operatorId)]));
 if(s.responsible&&!actors.has(s.responsible))actors.set(s.responsible,'Sin operaciones');
 const filter=s.view==='movimientos'&&s.w.drinks?.live?'<label class="operator-filter">Responsable<select id="operator-filter"><option value="">Todo el equipo</option>'+
  [...actors].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,label])=>'<option value="'+esc(id)+'" '+(s.responsible===id?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>':'';
 const title=isCash?(full?'Movimientos que componen el saldo actual':'Movimientos de caja del período'):(s.view==='ventas'||s.filter==='ventas')?'Ventas confirmadas':s.filter==='cobros'?'Cobros confirmados':s.filter.startsWith('producto-')?'Ventas del producto':'Operaciones del período';
 return (isCash?'<div class="cards">'+s.w.accounts.map(a=>'<div class="metric"><span>'+esc(a.name)+'</span><b class="number">'+money(a.balance,a.currency)+'</b><small>Saldo actual</small></div>').join('')+'</div>':'')+'<section class="panel">'+header(title,full?'Historial completo del evento':s.period==='hoy'?'Hoy, hora de Uruguay':'Todo el evento',reportActions(s,ops.length))+filter+(ops.length?table(isCash?['Fecha','Origen','Cuenta','Antes','Cambio','Después','']:['Fecha','Operación','Responsable','Importe',''],ops.flatMap(o=>isCash?o.cash.filter(m=>m.type==='CASH').map(m=>'<tr><td>'+date(o.at)+' '+time(o.at)+'</td><td>'+esc(o.reason||o.type)+'</td><td>'+esc(m.name)+'</td><td>'+money(m.before,m.currency)+'</td><td>'+money(m.delta,m.currency)+'</td><td>'+money(m.after,m.currency)+'</td><td>'+opButton(o)+'</td></tr>'):['<tr><td>'+date(o.at)+' '+time(o.at)+'</td><td>'+esc(kinds[o.type]||o.type)+'</td><td>'+esc(personLabel(o.operator,o.operatorId))+'</td><td>'+(s.filter==='cobros'?o.payments.map(p=>money(p.amount,p.currency)).join(' + '):o.saleId?money(o.total,o.currency):o.refund?'− '+money(o.refund.amount):o.purchase?money(o.purchase.total):o.supplierPayment?money(o.supplierPayment.amount):'—')+'</td><td>'+opButton(o)+'</td></tr>'])):empty('Sin operaciones para este filtro.'))+'</section>';
}
export function users(s){
 return '<div class="columns"><section class="panel">'+header('Personas autorizadas')+table(['Nombre','Correo','Rol'],s.w.members.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+esc(m.email)+'</td><td>'+roles[m.role]+'</td></tr>'))+'</section><div class="stack"><form id="access" class="panel form"><h2>Autorizar en este evento</h2><label>Correo del usuario<input type="email" name="email" required></label><label>Rol<select name="role"><option value="OPERATOR">Operador</option><option value="VIEWER">Solo lectura</option><option value="ADMIN">Administración del evento</option></select></label><button class="primary">Guardar acceso</button></form><details class="panel"><summary>Crear usuario de plataforma</summary><form id="newuser" class="form section-spacer"><label>Nombre<input name="displayName" required maxlength="150"></label><label>Correo<input name="email" type="email" required></label><label>Contraseña inicial<input type="password" name="password" minlength="15" autocomplete="new-password" required></label><button class="btn">Crear usuario</button></form></details></div></div>';
}

