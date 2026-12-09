// Composiciones de diseño con datos ficticios. No se conecta a servicios.
const assets='../../../../public/pool/';
const name='Noche en la Rambla';
const ledger=[
 {time:'21:04',id:'V-101',sale:'1 Fernet con cola',before:0,change:250,after:250},
 {time:'21:09',id:'V-102',sale:'2 cervezas rubias',before:250,change:380,after:630},
 {time:'21:16',id:'V-103',sale:'2 Fernet con cola',before:630,change:500,after:1130}
];
const sum=ledger.reduce((a,r,i)=>{if(r.before!==a||r.before+r.change!==r.after)throw Error('Movimiento inconsistente '+i);return r.after},0);
const money=n=>'UYU '+String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const view=Number(document.body.dataset.view);
const notes=(items)=>items.map(([a,b])=>'<div class="note"><b>'+a+'</b><span>'+b+'</span></div>').join('');
const mark='<span class="brand"><b>M</b>More Price</span>';
function frame(section,content,dark){
 const nav=['Resumen','Punto de venta','Inventario','Caja y cobros','Movimientos','Usuarios'];
 return '<div class="layout '+(dark?'dark':'light')+'"><aside class="rail">'+mark+'<img src="'+assets+'branding/sidebar-logo.png" alt="PoolXParty">'+nav.map(n=>'<div class="nav '+(n===section?'active':'')+'">'+n+'</div>').join('')+'</aside><main><div class="crumb">Mis eventos　›　'+name+'　›　<b>'+section+'</b></div><div class="content">'+content+'</div></main></div>';
}
const tile=(slug,title,price)=>'<div class="tile"><img src="'+assets+'productos/'+slug+'.png" alt=""><strong>'+title+'</strong><small>'+money(price)+'</small></div>';
function caption(t){return '<p class="caption">More Price · Propuesta de diseño · Datos simulados · '+t+'</p>';}
function desk(screen,items,title){return screen+'<aside class="footnote">'+notes(items)+'</aside>'+caption(title);}
function mobile(title,body,items,dark){
 return '<div class="mobileboard"><div class="phone '+(dark?'dark':'light')+'"><div class="mobilebar">'+mark+'<span>PoolXParty</span></div>'+body+'</div><aside class="mnotes"><h2>'+title+'</h2>'+notes(items)+caption('Vista de 390 px')+'</aside></div>';
}
function summary(){
 const stats=['Ventas','Cobros recibidos','Saldo registrado en efectivo'];
 const content='<div class="cols"><section><img class="hero" src="'+assets+'branding/banner-superior.png" alt="PoolXParty"><div class="between"><div><h1>Resumen</h1><small>Fecha por definir · Hora de Uruguay</small></div><span class="tag">En curso</span></div><div class="kpis">'+stats.map((s,i)=>'<div class="stat">'+s+'<b>'+money(sum)+'</b><small>'+['3 ventas del evento','3 cobros en efectivo','Caja · Barra principal'][i]+'</small><br><span>Ver '+['ventas','cobros','movimientos'][i]+' →</span></div>').join('')+'</div><div class="panel"><div class="between"><h2>Ventas del evento</h2><small>Importe por operación</small></div><svg viewBox="0 0 600 110" preserveAspectRatio="none" width="100%" height="110" role="img" aria-label="Ventas por operación: 250, 380 y 500 pesos"><path d="M60 60 L300 34 L540 10 L540 110 L60 110Z" fill="#327f66" opacity=".22"/><path d="M60 60 L300 34 L540 10" stroke="#55dfa7" fill="none" stroke-width="3"/></svg><div class="chartlabels">'+ledger.map(r=>'<span>'+r.time+' · '+money(r.change)+'</span>').join('')+'</div></div></section><aside><h2>Punto de venta</h2><small>Venta en barra</small><div class="products">'+tile('fernet-cola','Fernet con cola',250)+tile('cerveza-rubia','Cerveza rubia',190)+'</div><div class="panel"><h3>Pedido actual</h3><div class="row">2 × Fernet <b>'+money(500)+'</b></div><div class="green wide">Cobrar UYU 500</div></div></aside></div>';
 return desk(frame('Resumen',content,true),[['Marca y evento','El marco identifica la plataforma y el evento; el banner conserva la identidad del evento.'],['Tres importes, tres destinos','Ventas, cobros y saldo pueden coincidir. Cada tarjeta declara qué lista abre.'],['Fecha con procedencia','El banner usa la misma regla que el selector. La fecha de carga queda fuera de la presentación.']],'Resumen de escritorio');
}
function pos(){
 const keys=['QWERTYUIOP','ASDFGHJKL','ZXCVBNM'].map(r=>'<div>'+[...r].map(k=>'<i>'+k+'</i>').join('')+'</div>').join('');
 return mobile('Venta en barra','<div class="mcontent"><small>'+name+' › Venta rápida</small><h1>Punto de venta</h1><div class="search">Buscar producto　│fer</div><div class="products">'+tile('fernet-cola','Fernet con cola',250)+'</div><div class="row"><b>Pedido actual</b><span>2 unidades</span></div><div class="row">Fernet con cola <b>−　2　+</b></div></div><div class="dock"><div class="between"><span>Total en efectivo</span><b>UYU 500</b></div><div class="green">Cobrar UYU 500 en efectivo</div></div><div class="keyboard" aria-label="Teclado simulado">'+keys+'</div>',[['Teclado abierto','La acción se mantiene dentro del área visible, inmediatamente encima del teclado.'],['Respuesta interrumpida','Conservar total y pedido. En el mismo lugar, «Consultar cobro» reutiliza la clave del primer intento.'],['Venta confirmada','«Nueva venta» queda como acción principal. «Ver detalle» abre la operación confirmada si está disponible.']],true);
}
function stock(){
 return mobile('Reposición de stock','<div class="mcontent"><small>Inventario › Reponer stock</small><h1>Revisá el resultado</h1><div class="steps"><b></b><b></b><b></b><b></b><b></b></div><small>Paso 4 de 5 · Vista previa</small><div class="panel"><h2>0 ingresos listos</h2><p>999 filas rechazadas · 0 observadas</p><div class="row">Filas vacías <b>991</b></div><div class="row">Otras filas rechazadas <b>8</b></div></div><div class="hint"><b>Revisá la columna de precio</b><p>Precio informativo ← Precio incluye IVA</p><strong>Sí · No · No</strong><p>Elegí la columna que contiene el importe.</p></div><span class="link">Ver detalle por fila →</span></div><div class="dock"><div class="action wide">Revisar columnas</div></div>',[['Resultado arriba','El operador ve que hay cero ingresos válidos antes de recorrer la tabla.'],['Totales conciliables','991 + 8 = 999. Las filas vacías se agrupan dentro del resultado que devolvió el servidor.'],['Revisión local','Volver al mapeo mantiene archivo, hoja y selecciones. Cambiar una columna invalida la vista previa.']],false);
}
function cash(dark){
 const rows=ledger.map((r,i)=>'<tr class="'+(i===2?'chosen':'')+'"><td>'+r.time+' · '+r.id+'</td><td>'+money(r.before)+'</td><td>+'+money(r.change)+'</td><td>'+money(r.after)+'</td></tr>').join('');
 const content='<p class="eyeline">← Volver al Resumen</p><div class="head"><div><h1>Caja y cobros</h1><p class="muted">'+name+' · Todo el evento</p></div><span class="ghost">Todo el evento　⌄</span></div><div class="panel"><small>Saldo registrado en efectivo</small><b class="big">'+money(sum)+'</b><span>Barra principal · Cuenta de efectivo en UYU</span></div><div class="cashgrid"><section class="panel"><h2>Movimientos de la cuenta</h2><small>Orden cronológico · 3 cobros en efectivo</small><table><thead><tr><th>Hora / venta</th><th>Antes</th><th>Cambio</th><th>Después</th></tr></thead><tbody>'+rows+'</tbody></table><div class="row"><b>Total de cambios</b><b>+'+money(sum)+'</b></div></section><aside class="panel"><span class="tag">Movimiento seleccionado</span><h2>Venta V-103</h2><small>21:16 · Barra principal</small><div class="row">2 × Fernet con cola <b>500</b></div><div class="row">Cobro en efectivo <b>UYU 500</b></div><p class="eyeline">UYU 630 + 500 = UYU 1.130</p><small>Saldo posterior del movimiento</small></aside></div>';
 return desk(frame('Caja y cobros',content,dark),[['Origen del importe','El indicador abre esta cuenta y conserva evento, período y filtro de origen.'],['Secuencia comprobable','El saldo posterior de cada fila es el saldo anterior de la siguiente.'],['Alcance del saldo','Solo efectivo en UYU. El conteo físico y la diferencia de arqueo requieren nuevos datos.']],'Caja de escritorio · '+(dark?'modo oscuro':'modo claro'));
}
document.body.innerHTML=[summary,pos,stock,()=>cash(false),()=>cash(true)][view]();
