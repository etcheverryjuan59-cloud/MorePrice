import {esc,n,money,href,periodOps} from './views.js';
import {icon} from './icons.js';
import {getStockAlertThreshold} from './stock-alerts.js';
export const slugs={'Agua mineral':'agua-mineral','Aperol spritz':'aperol-spritz','Cerveza rubia':'cerveza-rubia','Fernet con cola':'fernet-cola','Gin tonic':'gin-tonic','Limonada':'limonada'};
export const modes={ventas:'Importe',productos:'Importe'};
const colors=['#00f28c','#ee45ff','#15dafa','#ffd728','#acb3c6'];
const zone='America/Montevideo';
const time=t=>new Date(t).toLocaleTimeString('es-UY',{hour:'2-digit',minute:'2-digit',timeZone:zone});
const heading=(key,title)=>'<div class="chart-heading"><h2>'+icon('chart')+title+'</h2><div class="toggle">'+['Importe','Unidades'].map(m=>'<button data-mode="'+key+'" aria-pressed="'+(modes[key]===m)+'">'+m+'</button>').join('')+'</div></div>';
const series=name=>({name,values:Array(12).fill(0)});
const sum=z=>z.values.reduce((a,v)=>a+v,0);
function graph(lines,labels,id,unit){
 const max=Math.max(1,...lines.flatMap(z=>z.values)), x=i=>44+i*40,y=v=>136-v/max*117;
 const axis=Array.from({length:5},(_,i)=>'<line x1="44" x2="484" y1="'+y(max*i/4)+'" y2="'+y(max*i/4)+'"/><text x="38" y="'+(y(max*i/4)+4)+'" text-anchor="end">'+n(max*i/4)+'</text>').join('');
 const paths=lines.map((s,j)=>{
 const color=colors[j%5], key=id+j;
 const path=s.values.reduce((d,v,i)=>i?d+' C'+(x(i)-20)+' '+y(s.values[i-1])+','+(x(i)-20)+' '+y(v)+','+x(i)+' '+y(v):'M44 '+y(v),'');
 return '<g data-series="'+key+'"><defs><linearGradient id="fill'+key+'" x1="0%" x2="0%" y1="0%" y2="100%"><stop stop-color="'+color+'" stop-opacity=".7"/><stop offset="1" stop-color="'+color+'" stop-opacity=".025"/></linearGradient></defs><path d="'+path+' L484 136 H44 Z" fill="url(#fill'+key+')"/><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2"/>'+s.values.map((v,i)=>'<circle tabindex="0" cx="'+x(i)+'" cy="'+y(v)+'" r="2.8" fill="white" stroke="'+color+'" aria-label="'+esc(s.name+' '+labels[i]+' '+unit+' '+n(v))+'"><title>'+esc(s.name+' · '+labels[i]+' · '+unit+' '+n(v))+'</title></circle>').join('')+'</g>';
 }).join('');
 return '<svg class="spark" viewBox="0 0 500 161" preserveAspectRatio="none" aria-label="'+esc(unit+' por intervalo')+'"><g class="axes">'+axis+labels.map((v,i)=>i%2===0?'<text x="'+x(i)+'" y="156" text-anchor="middle">'+esc(v)+'</text>':'').join('')+'</g>'+paths+'</svg>';
}
export function dashboard(s){
 const w=s.w,cur=w.event.currency,ops=periodOps(s),sales=ops.filter(o=>o.saleId&&o.currency===cur);
 const times=ops.map(o=>Date.parse(o.at)),day=86400000,offset=10800000;
 const midnight=t=>Math.floor((t-offset)/day)*day+offset;
 const start=midnight(times.length?Math.min(...times):Date.now()), end=midnight(times.length?Math.max(...times):Date.now())+day;
 const bucket=t=>Math.min(11,Math.floor((Date.parse(t)-start)*12/(end-start)));
 const labels=Array.from({length:12},(_,i)=>end-start===day?String(i*2).padStart(2,'0')+' h':new Date(start+i*(end-start)/12).toLocaleDateString('es-UY',{day:'numeric',month:'numeric',timeZone:zone}));
 const revenue=series('Ventas'),paid=new Map(),products=new Map();
 for(const o of ops)for(const p of o.payments.filter(p=>p.currency===cur)){
 const name=({CASH:'Efectivo',DEBIT:'Tarjeta',CREDIT:'Tarjeta',QR:'QR'})[p.method]||p.method;
 if(!paid.has(name))paid.set(name,series(name));paid.get(name).values[bucket(o.at)]+=Number(p.amount);}
 for(const o of sales){
 const i=bucket(o.at);revenue.values[i]+=modes.ventas==='Importe'?Number(o.total):o.items.reduce((a,l)=>a+Number(l.quantity),0);
 for(const l of o.items){if(!products.has(l.id))products.set(l.id,series(l.name));products.get(l.id).values[i]+=Number(modes.productos==='Importe'?l.amount:l.quantity);}}
 const ranked=[...products.values()].sort((a,b)=>sum(b)-sum(a)),top=ranked.slice(0,4);
 if(ranked.length>4){const rest=series('Otros');for(const r of ranked.slice(4))r.values.forEach((v,i)=>rest.values[i]+=v);top.push(rest);}
 const methods=[...paid.values()],collected=methods.reduce((a,m)=>a+sum(m),0);
 const cash=w.accounts.filter(a=>a.currency===cur),alerts=w.products.filter(p=>Number(p.quantity)<=getStockAlertThreshold());
 const val=v=>'<span class="number"><em>'+esc(cur)+'</em> '+n(v)+'</span>', dest=(v,f='')=>esc(href(s,v,f));
 const productSum=top.reduce((a,z)=>a+sum(z),0);
 return '<div class="cards pool-kpi"><a class="metric" href="'+dest('movimientos','ventas')+'"><span>'+icon('chart')+'Ventas</span>'+val(sales.reduce((a,o)=>a+Number(o.total),0))+'<small>'+sales.length+' '+(sales.length===1?'venta confirmada':'ventas confirmadas')+'</small></a><a class="metric pay-stat" href="'+dest('movimientos','cobros')+'"><span>'+icon('wallet')+'Cobros '+val(collected)+'</span><div class="mini-chart">'+graph(methods,labels,'pay',cur)+'<div>'+methods.map((m,i)=>'<small><i style="background:'+colors[i%5]+'"></i>'+esc(m.name)+' '+Math.round(sum(m)*100/collected)+'%</small>').join('')+'</div></div></a><a class="metric" href="'+dest('caja','saldo')+'"><span>'+icon('wallet')+'Saldo de caja</span>'+val(cash.reduce((a,c)=>a+Number(c.balance),0))+'<small>'+cash.length+(cash.length===1?' caja activa':' cajas activas')+'</small></a></div>'+
 '<div class="pool-row upper"><section class="panel">'+heading('ventas','Ventas del evento')+graph([revenue],labels,'sale',modes.ventas==='Importe'?cur:'ud.')+'</section><section class="panel alerts"><h2>'+icon('alert')+'Requiere atención <b class="count">'+alerts.length+'</b></h2>'+alerts.map(p=>'<button class="row" data-product="'+p.id+'">'+(['aperol-spritz','cerveza-rubia','gin-tonic'].includes(slugs[p.name])?'<img src="/pool/alertas/'+slugs[p.name]+'.png" alt="">':'')+'<span class="info">'+esc(p.name)+'<small>Stock bajo · '+n(p.quantity)+' ud.</small></span>'+icon('chevron')+'</button>').join('')+(!alerts.length?'<p>Sin alertas de stock.</p>':'')+'</section></div>'+
 '<div class="pool-row lower"><section class="panel">'+heading('productos','Ventas por producto')+graph(top,labels,'product',modes.productos==='Importe'?cur:'ud.')+'<div class="legends">'+(top.map((z,i)=>'<button class="series" data-hide="product'+i+'" aria-pressed="true"><i style="background:'+colors[i]+'"></i>'+esc(z.name)+' <small>'+Math.round(sum(z)*100/productSum)+'%</small></button>').join('')||'Sin ventas en el período')+'</div></section><section class="panel history"><h2>'+icon('clock')+'Últimos movimientos</h2>'+ops.slice(0,3).map(o=>'<button class="row" data-op="'+o.id+'">'+icon(o.saleId?'pos':'box')+'<span class="info">'+esc(o.saleId?'Venta en efectivo':o.reason||o.type)+'<small>'+esc(o.operator)+' · '+time(o.at)+'</small></span>'+(o.saleId?'<strong>'+money(o.total,o.currency)+'</strong>':'')+icon('chevron')+'</button>').join('')+'<a href="'+dest('movimientos')+'">Ver historial →</a></section></div>';
}
