'use strict';
const $ = id => document.getElementById(id);
const escapeText = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => '$ ' + Number(value).toLocaleString('es-UY',{maximumFractionDigits:2});
const timezone='America/Montevideo';
const stamp=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,dateStyle:'short',timeStyle:'short'}).format(date);
function clock(){const now=new Date();document.querySelector('time').textContent=now.toLocaleTimeString('es-UY',{timeZone:timezone,hour:'2-digit',minute:'2-digit'});$('day').textContent=now.toLocaleDateString('es-UY',{timeZone:timezone,weekday:'short',day:'numeric',month:'short'});}
clock();setInterval(clock,15000);
function applyTheme(theme){document.documentElement.dataset.theme=theme;document.querySelectorAll('.theme').forEach(b=>{b.textContent=theme==='dark'?'☀':'☾';b.title=theme==='dark'?'Usar tema claro':'Usar tema oscuro'});if(salesChartInstance)initSalesChart()}
applyTheme(localStorage.getItem('tuki.theme')||'light');
function toggleTheme(){const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme(theme);localStorage.setItem('tuki.theme',theme)}
const names=['Fernet Branca 750 ml','Coca-Cola 1,5 L','Johnnie Walker Red Label 750 ml','Jägermeister 700 ml','Johnnie Walker Black Label 750 ml','Gin tonic','Fernet con Coca','Cerveza lata','Agua mineral 500 ml','Tónica 354 ml','Ginger ale 354 ml','Whisky con hielo'];
names.forEach((name,i)=>{let p=i===8?products[1]:null;if(!p){p={id:nextIds.product++,name,sku:['FER-750','COC-15','JW-RL-750','JAG-700','JW-BL-750','GNT-001','FER-CC-001','CERV-LAT','','TON-354','GIN-354','WHI-001'][i],price:[850,150,1200,1500,2200,1200,1000,350,200,300,300,1800][i],category:'bebidas',stock:30,cost:0,desc:''};products.push(p)}p.image='assets/p'+i+'.jpg'});
products.sort((a,b)=>(a.image?parseInt(a.image.slice(8)):99)-(b.image?parseInt(b.image.slice(8)):99));
// Operaciones de ejemplo del prototipo. Las tres series usan el mismo registro de ventas.
for(const daysAgo of [7,1,0]){
 const day=stamp(new Date(Date.now()-daysAgo*86400000)).slice(0,10);
 const lastHour=daysAgo?22:Number(stamp().slice(11,13));
 for(let h=0;h<=lastHour;h+=2){
  const product=products[(h+daysAgo)%12],qty=1+(h%3),subtotal=product.price*qty;
  const iva=Math.round(subtotal*IVA*100)/100;
  ventas.push({id:'D-'+day.replaceAll('-','')+'-'+String(h).padStart(2,'0'),date:day+' '+String(h).padStart(2,'0')+':00',
   type:h%6?'e-Ticket':'e-Factura',items:[{name:product.name,sku:product.sku,qty,price:product.price}],
   method:h%4?'débito':'efectivo',subtotal,iva,total:subtotal+iva,rate:IVA});
 }
}
const table=(heads,rows)=>'<div class="scroll"><table class="data"><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const btn=(label,action)=>'<button class="action" data-click="'+action+'">'+label+'</button>';
function stats(section,labels,values){document.querySelectorAll('#section-'+section+' .stat-card').forEach((el,i)=>el.innerHTML='<i class="fas fa-'+['wallet','receipt','chart-line','box'][i]+' stat-icon"></i><div><small>'+labels[i]+'</small><strong>'+values[i]+'</strong></div>')}
const total=rows=>rows.reduce((n,v)=>n+v.total,0);
function cashRows(){return [...ventas.map(v=>({...v,kind:'Ingreso'})),...compras.filter(c=>c.pago==='efectivo').map(c=>({...c,kind:'Egreso',total:-c.total}))].sort((a,b)=>b.date.localeCompare(a.date))}
function refresh(){const today=ventas.filter(v=>v.date.startsWith(stamp().slice(0,10))),amount=total(today),avg=today.length?amount/today.length:0;
stats('dashboard',['Ventas de hoy','Operaciones','Ticket promedio','Stock bajo o agotado'],[money(amount),today.length,money(avg),products.filter(p=>p.stock<10).length]);
stats('caja',['Saldo actual','Ingresos hoy','Comprobantes','Ticket promedio'],[money(total(cashRows())),money(amount),today.length,money(avg)]);
stats('compras',['Cantidad de compras','Monto total','Compras pendientes'],[compras.length,money(total(compras)),compras.filter(c=>c.estado==='Pendiente').length]);}
renderCajaMovements=function(){refresh();$('cajaMovements').innerHTML=table(['Comprobante','Tipo','Fecha y hora','Monto'],cashRows().map(v=>[v.id,v.kind,escapeText(v.date),'<span class="'+(v.total<0?'negative':'positive')+'">'+money(v.total)+'</span>']))};
const compactChart=matchMedia('(max-width:640px) and (orientation:portrait)');
compactChart.addEventListener('change',()=>{if(salesChartInstance)initSalesChart()});
const periods='<select id="chartPeriod" data-change="initSalesChart()"><option value="0">Hoy</option><option value="1">Ayer</option></select>';
const chartPanel=$('salesChart').parentElement;chartPanel.className='chart-box';chartPanel.previousElementSibling.innerHTML='<h3>Comparación de ventas</h3>'+periods;
initSalesChart=function(){salesChartInstance?.destroy();const offset=Number($('chartPeriod').value),now=stamp(),colors=['#00a549','#1388cc','#e14a50'];const datasets=[0,1,7].map((back,i)=>{const date=stamp(new Date(Date.now()-(back+offset)*86400000)).slice(0,10);let acc=0;return {label:[offset?'Ayer':'Hoy','Día anterior','Semana pasada'][i],borderColor:colors[i],backgroundColor:colors[i],data:Array.from({length:24},(_,hour)=>{if(date===now.slice(0,10)&&hour>Number(now.slice(11,13)))return null;acc+=total(ventas.filter(v=>v.date.startsWith(date)&&Number(v.date.slice(11,13))===hour));return acc})}});const ink=getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();Chart.defaults.color=ink;salesChartInstance=new Chart($('salesChart'),{type:'line',data:{labels:Array.from({length:24},(_,i)=>i+' h'),datasets},options:{responsive:true,maintainAspectRatio:false,animation:false,plugins:compactChart.matches?{legend:{labels:{color:ink,usePointStyle:true,boxWidth:8,boxHeight:8}}}:{},scales:{x:compactChart.matches?{ticks:{color:ink,maxTicksLimit:7,maxRotation:0}}:{},y:{beginAtZero:true,ticks:{color:ink,maxTicksLimit:compactChart.matches?5:undefined,callback:money}}}}})};
function receipt(v){return v.type||'e-Ticket'}
function latest(){return [...ventas].sort((a,b)=>b.date.localeCompare(a.date))}
renderTopProducts=function(){const box=$('topProducts');box.previousElementSibling.textContent='Últimas ventas';box.innerHTML='<div class="actions">'+exportsBar()+'</div>'+table([],latest().slice(0,8).map(v=>['<span class="receipt">▤ '+receipt(v)+'</span><br>'+v.id,escapeText(v.date),money(v.total)]))};
function exportsBar(){return btn('Excel','exportVentasExcel()')+btn('PDF','exportVentasPDF()')+btn('Word','word()')}
function word(id){const rows=id?ventas.filter(v=>v.id===id):ventas;const value='Tuki · Comprobantes demostrativos\n\n'+rows.map(v=>[receipt(v)+' '+v.id,v.date,...v.items.map(i=>i.qty+' × '+i.name+' · '+money(i.price)),v.iva!=null?'IVA '+money(v.iva):'IVA sin desglose','Total '+money(v.total)].join('\n')).join('\n\n');const rtf='{\\rtf1\\ansi '+Array.from(value,c=>c==='\n'?'\\par ':c.charCodeAt(0)>127?'\\u'+c.charCodeAt(0)+'?':/[{}\\]/.test(c)?'\\'+c:c).join('')+'}';const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rtf],{type:'application/rtf'}));a.download='Tuki_'+(id||'ventas')+'.rtf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function excelOne(id){const v=ventas.find(v=>v.id===id);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([[receipt(v),v.id,v.date],['Producto','Cantidad','Precio'],...v.items.map(i=>[i.name,i.qty,i.price]),['IVA',v.iva??'Sin desglose'],['Total',v.total]]),'Comprobante');XLSX.writeFile(wb,'Tuki_'+id+'.xlsx')}
function preview(id){const v=ventas.find(v=>v.id===id);$('detailBody').innerHTML='<h3>'+receipt(v)+' '+id+'</h3>'+(v.customer?'<p>'+escapeText(v.customer)+'</p>':'')+'<p>Demostrativo · Sin valor fiscal</p>'+table(['Producto','Cantidad','Importe'],v.items.map(i=>[escapeText(i.name),i.qty,money(i.qty*i.price)]))+'<p>Total '+money(v.total)+'</p>';$('detail').showModal()}
document.body.insertAdjacentHTML('beforeend','<dialog id="detail" class="glass sheet"><div id="detailBody"></div><button class="action" data-click="closeDetail()">Cerrar</button></dialog>');
const originalVentas=renderVentas;
renderVentas=function(){originalVentas();const list=filteredSales();Array.from($('ventasTableBody').rows).forEach((row,i)=>{const v=list[i];if(!v)return;row.cells[0].innerHTML='<span class="receipt">▤ '+receipt(v)+'</span><br>'+v.id+(v.customer?'<small class="drink-sale-customer">'+escapeText(v.customer)+'</small>':'');row.cells[2].classList.add('positive');const args="('"+v.id+"')";row.cells[5].innerHTML='<div class="actions">'+[['Ver','preview'],['Excel','excelOne'],['PDF','downloadInvoicePDF'],['Word','word']].map(([l,f])=>btn(l,f+args)).join('')+'</div>'});renderTopProducts()};
document.querySelector('#section-ventas button[data-click="exportVentasPDF()"]').insertAdjacentHTML('afterend',btn('Word','word()'));
const baseCart=renderCart;
function viewOrder(){$('cartItems').parentElement.scrollIntoView({block:'start'})}
renderCart=function(){baseCart();
 const units=cart.reduce((sum,item)=>sum+item.qty,0);
 $('dockUnits').textContent=units+(units===1?' artículo':' artículos')+' · Total';
 $('dockTotal').textContent=$('cartTotal').textContent;
 Array.from($('cartItems').children).forEach((el,i)=>{const item=cart[i];if(!item)return;const p=products.find(p=>p.id===item.id);if(p?.image||p?.thumb){const img=new Image(32,40);img.src=p.image||p.thumb;img.alt='';el.prepend(img)}el.insertAdjacentHTML('beforeend',btn('✕','changeQty('+item.id+',-'+item.qty+')'))})};
function buyFrom(id){openCompraModal();$('compraProv').value=id;loadProvProducts()}
renderProveedores=function(){const q=$('provSearch').value.toLowerCase();const box=$('proveedoresGrid');box.className='glass sheet';box.innerHTML='<p>'+proveedores.length+' proveedores　 ·　 '+proveedores.length+' activos　 ·　 '+proveedores.filter(p=>p.catalog?.length).length+' catálogos</p>'+table(['Proveedor','Contacto','Acciones','Catálogo','Estado',''],proveedores.filter(p=>p.name.toLowerCase().includes(q)&&(!$('supplierFilter').value||Boolean(p.catalog?.length)===($('supplierFilter').value==='catalog'))).map(p=>[escapeText(p.name),escapeText(p.contact),'<div class="actions"><a class="action" href="mailto:'+encodeURIComponent(p.contact)+'">Enviar correo</a>'+btn('Ir a comprar','buyFrom('+p.id+')')+'</div>',(p.catalog?.length||0)+' productos '+btn('Importar','importToInventory('+p.id+')'),'<span class="tag">Activo</span>',btn('Editar','editProveedor('+p.id+')')]))};
renderCompras=function(){refresh();const period=$('purchasePeriod')?.value||'all';
const since=period==='all'?'':stamp(new Date(Date.now()-Number(period)*86400000)).slice(0,10);
const rows=compras.filter(c=>(!$('compraFilter').value||c.tipo===$('compraFilter').value)&&c.date>=since);const amounts=new Map();rows.forEach(c=>amounts.set(c.proveedor,(amounts.get(c.proveedor)||0)+c.total));const max=Math.max(1,...amounts.values());$('comprasList').innerHTML='<div class="pair"><div class="glass sheet"><h3>Monto por proveedor</h3><select aria-label="Período de compras" id="purchasePeriod" data-change="renderCompras()"><option value="all">Todo el período</option><option value="7">7 días</option><option value="30">30 días</option></select>'+Array.from(amounts,([name,n])=>'<p>'+escapeText(name)+' · '+money(n)+'</p><i class="bar" style="width:'+100*n/max+'%"></i>').join('')+'</div><div class="glass sheet"><h3>Reportes de stock</h3><p class="negative">Sin stock　'+products.filter(p=>!p.stock).length+'</p><p>Stock bajo　'+products.filter(p=>p.stock>0&&p.stock<10).length+'</p>'+btn('Ver productos',"showSection('inventory')")+'</div></div><div class="glass sheet"><h3>Compras recientes</h3>'+table(['Proveedor','Fecha','Estado','Monto'],rows.map(c=>[escapeText(c.proveedor),escapeText(c.date),'<span class="tag">Completada</span>',money(c.total)]))+'</div>';$('purchasePeriod').value=period};
const baseShow=showSection;
showSection=function(name){baseShow(name);document.body.classList.remove('nav-open');refresh();if(name==='dashboard'){renderTopProducts();initSalesChart()}if(name==='compras')renderCompras();window.scrollTo(0,0)};

function reportRows(name,records){
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(records),name);XLSX.writeFile(wb,'Tuki_'+name+'.xlsx')
}
function reportSuppliers(){reportRows('Proveedores',proveedores.map(p=>({Proveedor:p.name,Contacto:p.contact,Productos:p.catalog?.length||0})))}
function reportPurchases(){reportRows('Compras',compras.map(c=>({Proveedor:c.proveedor,Fecha:c.date,Tipo:c.tipo,Monto:c.total})))}
$('provSearch').insertAdjacentHTML('afterend','<select id="supplierFilter" aria-label="Filtrar proveedores" data-change="renderProveedores()"><option value="">Todos</option><option value="catalog">Con catálogo</option><option value="empty">Sin catálogo</option></select>'+btn('Reportes','reportSuppliers()'));
$('compraFilter').insertAdjacentHTML('afterend',btn('Reportes','reportPurchases()'));
