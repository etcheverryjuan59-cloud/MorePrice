import {n,money,esc,href,date,periodOps} from '../views.js';
import {imageFor} from './shop.js';
import {amount,scaled,simple} from './supply-money.js';
import {supplierStatement} from './payables.js';
import {accountLink,dueLabel,changeRow} from './accounts.js';
import {shiftBody,shiftWarning} from './shift-ledger.js';

const normalize=value=>String(value??'').trim().replace(/\s+/g,' ').toUpperCase();
const search=value=>normalize(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[-_]/g,' ');
const option=(id,text)=>`<option value="${esc(id)}">${esc(text)}</option>`;
const pendingKey=s=>'tuki:inbound:'+s.w.event.id+':'+s.w.userId;
const cashName=payment=>payment==='CASH'?'Efectivo':payment==='CREDIT'?'A crédito':'Transferencia';
const subtotal=i=>(scaled(i.quantity,3)*scaled(i.unitCost,2)+500n)/1000n;
const product=(s,id)=>s.w.products.find(p=>p.id===id);
const itemName=(s,i)=>product(s,i.productId)?.name||i.name||'Producto';
const active=()=>document.querySelector('#detail[open] #inbound');
const host=()=>document.getElementById('inbound');
const find=selector=>host().querySelector(selector);
const link=(s,page,label)=>`<a class="btn" href="${esc(href(s,page))}">${label}</a>`;
export function historyView(s){
  if(!s.w.drinks)return '';
  const orders=periodOps(s).filter(o=>o.purchase);
  const debts=new Map();
  for(const id of new Set(orders.filter(o=>o.purchase.payment==='CREDIT').map(o=>o.purchase.supplierId))){
    for(const d of supplierStatement(s.w,id).debts)debts.set(d.operation.id,scaled(d.pending));
  }
  const pending=orders.reduce((a,o)=>a+(debts.get(o.id)||0n),0n);
  const disbursed=periodOps(s).reduce((a,o)=>a+(o.supplierPayment?.payment==='CASH'?scaled(o.supplierPayment.amount):0n),0n);
  const sum=items=>items.reduce((a,o)=>a+scaled(o.purchase.total,2),0n);
  const recover=localStorage.getItem(pendingKey(s));
  return `<div class="purchases">
    <div class="inbound-actions">${s.canSupply?'<button class="primary" data-buy="">'+(recover?'Recuperar operación':'+ Nueva compra')+'</button>':''}
    ${s.canSupply&&s.w.drinks.live?'<button class="btn" data-buy="new-supplier">+ Nuevo proveedor</button>':''}
    <button class="btn" data-export ${!orders.length||s.stale?'disabled':''}>Exportar Excel</button></div>
    <section class="panel buy-overview"><div><small>Total comprado</small><b>${amount(sum(orders))}</b></div>
    <div><small>Salidas de efectivo</small><b>${amount(sum(orders.filter(o=>o.purchase.payment==='CASH'))+disbursed)}</b></div></section>
    <a class="panel buy-recent" href="${esc(href(s,'cuentas'))}"><span>Por pagar de estas compras<small>Ver cuentas corrientes ›</small></span><strong>${amount(pending)}</strong></a>
    <h2>${orders.length} ${orders.length===1?'compra':'compras'} · ${s.period==='hoy'?'Hoy':'Todo el evento'}</h2>
    ${orders.map(o=>`<button class="panel buy-recent" data-op="${o.id}"><span><strong>${esc(o.purchase.supplierName)}</strong>
      <small>${date(o.at)} · ${o.purchase.items.length} ${o.purchase.items.length===1?'producto':'productos'}</small></span>
      <span><strong>${amount(scaled(o.purchase.total,2))}</strong><small>${cashName(o.purchase.payment)} ›</small>
      ${o.purchase.payment==='CREDIT'?'<small>'+(debts.has(o.id)?'Pendiente '+amount(debts.get(o.id)):'Saldada')+'</small>':''}</span></button>`).join('')||
      '<div class="panel">Elegí un proveedor y registrá tu primera compra. El stock se actualiza al confirmar la recepción.</div>'}
  </div>`;
}

// Se conserva el cuerpo exacto hasta recibir respuesta, incluso si se cierra la pestaña.
export function openSupply({s,api,detail,reload},source,supplierId){
  if(!s.canSupply||s.stale)throw Error('Actualizá el evento antes de registrar movimientos.');
  const id=s.w.event.id,key=pendingKey(s);
  const previous=JSON.parse(localStorage.getItem(key)||'null');
  const show=(title,html)=>{
    detail(`<div id="inbound"><h2>${title}</h2>${html}<p role="alert" class="supply-error"></p></div>`);
    document.getElementById('detail').scrollTop=0;
  };
  const error=msg=>{if(active())find('.supply-error').textContent=msg};
  function review(record,back,duplicate=false){
    const {body,kind}=record;
    const buy=kind==='buy',cash=body.payment==='CASH',credit=body.payment==='CREDIT';
    const total=buy?body.items.reduce((sum,i)=>sum+subtotal(i),0n):0n;
    const vendor=s.w.drinks.suppliers.find(v=>v.supplierId===body.supplierId);
    const units=body.items.reduce((sum,i)=>sum+scaled(i.quantity,3),0n);
    const countNew=body.items.filter(i=>!i.productId).length;
    const account=s.w.accounts.find(a=>a.id===body.accountId);
    const low=cash&&(!account||Number(account.balance)<Number(total)/100);
    const retry=!!previous||!back;
    const lines=body.items.map(i=>{
      const p=product(s,i.productId);
      return `<div class="supply-row">${p?imageFor(p,true):''}<span><strong>${esc(itemName(s,i))}</strong>
        <small>${p?esc(p.sku):'Nuevo · '+esc(i.sku)+' · Venta '+money(i.unitPrice)}</small>
        <small>${buy?n(i.quantity)+' × '+money(i.unitCost):'+'+n(i.quantity)+' ud.'}${retry?'':' · Stock '+n(p?.quantity||0)+' → '+n(Number(p?.quantity||0)+Number(i.quantity))}</small>
        </span>${buy?'<b>'+amount(subtotal(i))+'</b>':''}</div>`;
    }).join('');
    const effect=cash?`Salida de ${amount(total)} · ${esc(account?.name)}`:credit?
      'Se suma a la cuenta del proveedor. La caja queda igual. '+dueLabel(body.dueDate):
      buy?'Transferencia externa. El efectivo queda igual.':'La importación suma stock sin movimientos de caja.';
    const owed=credit?scaled(supplierStatement(s.w,body.supplierId).balance):0n;
    show(retry?'Recuperar operación':buy?'Revisá la compra':'Revisá la importación',`
      ${retry?'<p>La respuesta quedó pendiente. Volvé a consultar con la misma referencia para evitar duplicados.</p>':''}
      <p><strong>${buy?esc(vendor?.name)+' · '+cashName(body.payment):'Altas · '+countNew+' / Reposiciones · '+(body.items.length-countNew)}</strong><br>
      ${body.items.length} ${body.items.length===1?'producto':'productos'} · +${n(Number(units)/1000)} ud.</p>
      <div class="supply-list">${lines}</div>
      <div class="supply-impact">${buy?'<strong>Total '+amount(total)+'</strong>':''}<span>${effect}</span>
      ${credit&&!retry?changeRow('Deuda estimada',amount(owed),amount(owed+total)):''}
      ${cash&&account&&!retry?'<small>Saldo estimado '+money(account.balance)+' → '+money(Number(account.balance)-Number(total)/100)+'</small>':''}</div>
      ${low&&!retry?'<p class="supply-error">Efectivo insuficiente. Revisá la cantidad o el medio de pago.</p>':''}
      ${duplicate&&!retry?'<label class="repeat-import"><input type="checkbox" id="repeat-inbound"> Ya se importaron estas cantidades. Quiero sumarlas otra vez.</label>':''}
      <div class="inbound-actions">${!retry?'<button class="btn" id="adjust-supply">Volver</button>':''}
      <button class="primary" id="apply-supply" ${!retry&&(low||duplicate)?'disabled':''}>${retry?'Recuperar confirmación':credit?'Confirmar recepción':buy?'Confirmar compra':'Confirmar importación'}</button></div>`);
    const btn=find('#apply-supply');
    if(!retry)find('#adjust-supply').onclick=back;
    if(duplicate&&!retry)find('#repeat-inbound').onchange=e=>{btn.disabled=!e.target.checked};
    btn.onclick=async()=>{
      if(btn.disabled)return;
      btn.disabled=true;
      const prior=localStorage.getItem(key);
      if(prior&&JSON.parse(prior).key!==record.key){error('Hay otra operación pendiente. Cerrá y volvé a entrar para recuperarla.');return;}
      const dialog=document.getElementById('detail');
      const prevent=e=>e.preventDefault();
      dialog.addEventListener('cancel',prevent);
      const close=document.getElementById('close-detail');
      close.disabled=true;
      if(!retry)find('#adjust-supply').disabled=true;
      if(find('#repeat-inbound'))find('#repeat-inbound').disabled=true;
      btn.textContent='Guardando…';
      try{
        localStorage.setItem(key,JSON.stringify(record));
        const result=await api('/events/'+id+(buy?'/purchases':'/inventory/imports/confirm'),'POST',body,record.key);
        localStorage.removeItem(key);
        show(buy?'Compra registrada':'Importación confirmada',`<p>${buy?esc(result.supplierName)+' · '+money(result.total):result.created+' productos nuevos'} · +${n(Number(units)/1000)} ud.</p>
          <div class="supply-impact">${effect}</div><p>Actualizando inventario…</p>`);
        await reload();
        if(!active())return;
        const op=s.w?.operations.find(o=>o.id===result.operationId);
        const balance=op?.cash[0];
        show(buy?'Compra registrada':'Importación confirmada',`
          <p>${buy?esc(result.supplierName)+' · '+money(result.total):result.created+' productos nuevos'} · +${n(Number(units)/1000)} ud.</p>
          <div class="supply-impact">${effect}${balance?'<strong>Saldo tras la compra '+money(balance.after)+'</strong>':''}</div>
          <div class="inbound-actions">${op?'<button class="btn" data-op="'+esc(op.id)+'">Ver detalle</button>':'<p>Recargá para consultar el movimiento.</p>'}
          ${credit?'<a class="btn" href="'+esc(accountLink(s,body.supplierId))+'">Ver cuenta corriente</a>':''}
          ${link(s,'inventario','Ver productos')}${cash?link(s,'caja','Ver caja'):''}</div>`);
      }catch(e){
        if(!active())return;
        if(!localStorage.getItem(key)){error('No se pudo actualizar la pantalla. Revisá Movimientos antes de repetir.');return;}
        if([400,403,404,409,413,422].includes(e.status)){
          localStorage.removeItem(key);
          if(!retry){review(record,back,duplicate);error(e.message);}
          else show('Revisá la operación','<p>'+esc(e.message)+'</p>'+link(s,'movimientos','Ver movimientos'));
        }else{
          review(record,null);
          error('No se recibió confirmación. Revisá la conexión y recuperá la operación.');
        }
      }finally{
        close.disabled=false;dialog.removeEventListener('cancel',prevent);
      }
    };
  }
  if(supplierId==='new-supplier'&&s.w.drinks.live){
    newSupplier(s,show,error,api,reload);
    return;
  }
  if(previous){review(previous,null);return;}
  if(source==='buy'&&s.w.drinks.live&&!s.w.products.length){
    show('Nueva compra','<p>Primero cargá los productos en el inventario. Si ya registraste la recepción al importarlos, no la ingreses otra vez.</p>'+link(s,'inventario','Ir a Productos'));
    return;
  }
  const submit=(body,back,duplicate)=>review({kind:source,body,key:crypto.randomUUID()},back,duplicate);
  if(source==='buy')purchase(s,supplierId,show,error,submit);
  else importProducts(s,api,show,error,submit);
}

function newSupplier(s,show,error,api,reload){
  show('Nuevo proveedor',`<form id="new-supplier">
    <label>Nombre o razón social<input id="supplier-name" name="name" maxlength="200" required autocomplete="organization"></label>
    <small>Los demás datos son opcionales.</small>
    <label>Contacto<input name="contact" maxlength="150"></label>
    <label>Teléfono<input name="phone" type="tel" maxlength="50"></label>
    <label>Correo electrónico<input name="email" type="email" maxlength="255"></label>
    <label>Ciudad<input name="city" maxlength="300"></label>
    <div class="inbound-actions"><button class="primary" type="submit" id="save-supplier">Guardar proveedor</button></div>
  </form>`);
  const form=find('#new-supplier'),save=find('#save-supplier');
  const dialog=document.getElementById('detail'),close=document.getElementById('close-detail');
  const prevent=e=>e.preventDefault();
  let last;
  form.onsubmit=async e=>{
    e.preventDefault();
    e.stopPropagation();
    if(save.disabled)return;
    const body=Object.fromEntries(new FormData(form));
    if(!body.name.trim()){error('Ingresá el nombre del proveedor.');return;}
    const fingerprint=JSON.stringify(body);
    if(!last||last.fingerprint!==fingerprint)last={fingerprint,key:crypto.randomUUID()};
    error('');
    save.disabled=close.disabled=true;
    dialog.addEventListener('cancel',prevent);
    try{
      const result=await api('/events/'+s.w.event.id+'/suppliers','POST',body,last.key);
      s.shop.search='';
      await reload();
      show('Proveedor guardado',`<p>${esc(result.name)}</p>
        <div class="inbound-actions">${link(s,'proveedores','Ver proveedores')}
        ${s.w?.products.length?'<button class="primary" data-buy="'+esc(result.supplierId)+'">Nueva compra</button>':link(s,'inventario','Ir a Productos')}</div>`);
    }catch(ex){
      error(ex.status&&ex.status<500?ex.message:'No recibimos confirmación. Volvé a guardar con los mismos datos.');
    }finally{
      save.disabled=close.disabled=false;
      dialog.removeEventListener('cancel',prevent);
    }
  };
}

function purchase(s,supplierId,show,error,submit){
  const vendors=s.w.drinks.suppliers;
  const accounts=s.w.accounts.filter(a=>a.currency==='UYU');
  const items=new Map();
  let payment='',accountId=accounts[0]?.id,dueDate='';
  const render=()=>{
    show('Nueva compra',`<p>Registrá solo productos que ya recibiste. Importes finales en UYU.</p>
      <label>Proveedor<select id="buy-vendor">${option('','Elegí un proveedor')}${vendors.map(v=>option(v.supplierId,v.name)).join('')}</select></label>
      <label>Buscar producto<input type="search" id="buy-search" autocomplete="off" placeholder="Nombre o código"></label>
      <div id="buy-results"></div>
      <div id="buy-items"></div>
      <label>Forma de pago<select id="buy-payment">${option('','Elegí una opción')}${option('CASH','Efectivo')}${option('TRANSFER','Transferencia externa')}${option('CREDIT','A crédito · Cuenta corriente')}</select></label>
      <div id="buy-credit"><label>Vencimiento opcional<input type="date" id="buy-due" value="${esc(dueDate)}"></label>
      <small>Confirmá al recibir la mercadería. El stock aumenta y el importe queda pendiente de pago.</small></div>
      <label id="buy-cash">Caja<select id="buy-account">${accounts.map(a=>option(a.id,a.name+' · '+money(a.balance))).join('')}</select></label>
      <div id="buy-shift"></div>
      <div class="inbound-actions buy-total"><strong id="buy-total"></strong><button class="primary" id="buy-review">Revisar compra</button></div>`);
    const vendor=find('#buy-vendor'),method=find('#buy-payment'),account=find('#buy-account'),input=find('#buy-search');
    vendor.value=supplierId||'';method.value=payment;account.value=accountId||'';
    const results=()=>{
      const id=vendors.find(v=>v.supplierId===supplierId)?.id;
      const q=search(input.value);
      input.disabled=!id;
      const rows=s.w.products.filter(p=>!items.has(p.id)&&(q?search(p.name+' '+p.sku).includes(q):p.sample?.supplierId===id||p.lastSupplier===id));
      const html=rows.slice(0,q?24:4).map(p=>`<button type="button" class="supply-row" data-pick="${p.id}">${imageFor(p,true)}
        <span><strong>${esc(p.name)}</strong><small>${esc(p.sku)} · Stock ${n(p.quantity)}</small></span><b>＋</b></button>`).join('');
      find('#buy-results').innerHTML=id?(q?'':'<small>Sugeridos del proveedor · Buscá para ver otros</small>')+(html||'<small>Sin coincidencias disponibles.</small>'):'';
    };
    const lines=()=>[...items].map(([productId,i])=>({productId,quantity:simple(i.quantity,3),unitCost:simple(i.unitCost,2)}));
    const totals=()=>{
      const all=lines();
      const valid=all.length&&all.every(i=>i.quantity&&i.unitCost&&subtotal(i)>0n);
      find('#buy-total').textContent=valid?'Total '+amount(all.reduce((sum,i)=>sum+subtotal(i),0n)):all.length?'Revisá cantidades y costos':'Sin productos';
      find('#buy-cash').hidden=payment!=='CASH';
      find('#buy-credit').hidden=payment!=='CREDIT';
      const warning=payment==='CASH'?shiftWarning(s,accountId):'';
      find('#buy-shift').innerHTML=warning;
      find('#buy-review').disabled=!!warning||!supplierId||!valid||!payment||(payment==='CASH'&&!accountId);
      error('');
    };
    const selection=()=>{
      find('#buy-items').innerHTML=[...items].map(([id,i])=>`<div class="buy-line" data-line="${id}">
        <strong>${esc(product(s,id).name)}</strong><button class="linkbtn" data-drop="${id}">Quitar</button>
        <label>Cantidad<input data-field="quantity" inputmode="decimal" value="${esc(i.quantity)}"></label>
        <label>Costo unitario<input data-field="unitCost" inputmode="decimal" value="${esc(i.unitCost)}" placeholder="UYU"></label>
      </div>`).join('');
      totals();results();
    };
    vendor.onchange=()=>{supplierId=vendor.value;input.value='';results();totals()};
    method.onchange=()=>{payment=method.value;totals()};
    find('#buy-due').oninput=e=>{dueDate=e.target.value};
    account.onchange=()=>{accountId=account.value;totals()};
    input.oninput=results;
    find('#buy-results').onclick=e=>{
      const id=e.target.closest('[data-pick]')?.dataset.pick;
      if(!id)return;
      const p=product(s,id);
      items.set(id,{quantity:'1',unitCost:p.lastCost||p.sample?.cost||''});
      input.value='';selection();
      find('[data-line="'+id+'"]').scrollIntoView({block:'nearest'});
    };
    find('#buy-items').oninput=e=>{
      const field=e.target.dataset.field;
      if(field){items.get(e.target.closest('[data-line]').dataset.line)[field]=e.target.value;totals();}
    };
    find('#buy-items').onclick=e=>{
      const id=e.target.closest('[data-drop]')?.dataset.drop;
      if(id){items.delete(id);selection();}
    };
    find('#buy-review').onclick=()=>submit({supplierId,payment,...(payment==='CASH'?{accountId,...shiftBody(s.w,accountId)}:{}),
      ...(payment==='CREDIT'&&dueDate?{dueDate}:{}),items:lines()},render);
    selection();
  };
  render();
}

const fields=[
  ['sku','Código',['CODIGO','SKU','COD','CODIGO DE PRODUCTO']],
  ['quantity','Cantidad',['CANTIDAD','STOCK','STOCK (U.)','UNIDADES','CANT.','STOCK ACTUAL']],
  ['name','Nombre',['NOMBRE','PRODUCTO','DESCRIPCION','ARTICULO']],
  ['unitPrice','Precio de venta',['PRECIO','PRECIO DE VENTA','PRECIO VENTA','PRECIO ($)','PRECIO CON IVA','PRECIO UNITARIO']]
];
const keyOf=value=>search(value).replace(/[^A-Z0-9]/g,'');
function importProducts(s,api,show,error,submit){
  let tables,index=0,header=0,columns={},fileName='';
  const map=()=>{
    const rows=tables[index].rows;
    header=rows.findIndex(row=>fields.slice(0,2).every(([, ,names])=>row.some(cell=>names.some(name=>keyOf(name)===keyOf(cell)))));
    if(header<0)header=0;
    columns={};
    for(const [field,,names] of fields){
      const at=(rows[header]||[]).findIndex(cell=>names.some(name=>keyOf(name)===keyOf(cell)));
      columns[field]=at<0?'':String(at);
    }
    render();
  };
  const validate=()=>{
    try{
      const indices=Object.values(columns).filter(x=>x!=='');
      if(!columns.sku||!columns.quantity||new Set(indices).size!==indices.length)throw Error('Elegí columnas distintas para el código y la cantidad.');
      const rows=tables[index].rows.slice(header+1);
      const catalog=new Map(s.w.products.map(p=>[normalize(p.sku),p]));
      const seen=new Set(),items=[];
      rows.forEach((row,i)=>{
        if(row.every(cell=>!String(cell).trim()))return;
        const get=k=>String(row[columns[k]]??'').trim();
        const bad=msg=>{throw Error('Fila '+(i+header+2)+' · '+msg)};
        const sku=normalize(get('sku')),quantity=simple(get('quantity'),3);
        if(!sku||!quantity)bad('Falta el código o la cantidad positiva. Usá hasta tres decimales.');
        if(seen.has(sku))bad('Código repetido '+sku+'. Unificá las cantidades.');
        seen.add(sku);
        const p=catalog.get(sku);
        if(p)items.push({productId:p.id,quantity});
        else{
          const name=get('name'),unitPrice=simple(get('unitPrice'),2);
          if(!name||!unitPrice)bad(sku+' es nuevo. Indicá nombre y precio de venta con hasta dos decimales.');
          items.push({sku,quantity,name,unitPrice});
        }
      });
      if(!items.length||items.length>200)throw Error('Usá entre 1 y 200 productos por importación.');
      const duplicate=s.w.operations.some(o=>o.type==='STOCK_IMPORT'&&o.stock.length===items.length&&
        items.every(i=>o.stock.some(m=>m.id===i.productId&&Number(m.delta)===Number(i.quantity))));
      submit({items},render,duplicate);
    }catch(e){error(e.message);}
  };
  const render=()=>{
    show('Importar productos',`<p>${esc(fileName)} · Las cantidades se suman al stock. Revisá que el archivo corresponda a una entrada nueva.</p>
      <label>Hoja<select id="load-sheet">${tables.map((t,i)=>option(i,t.name)).join('')}</select></label>
      <label>Fila de encabezados<select id="load-header">${tables[index].rows.slice(0,40).map((row,i)=>option(i,(i+1)+' · '+row.filter(Boolean).join(' · ').slice(0,52))).join('')}</select></label>
      <div class="load-map">${fields.map(([key,label])=>`<label>${label}<select data-column="${key}">${option('','Sin asignar')}${(tables[index].rows[header]||[]).map((c,i)=>option(i,c||'Columna '+(i+1))).join('')}</select></label>`).join('')}</div>
      <p>Para altas, completá nombre y precio final en UYU con IVA del 22 %. Los precios existentes se conservan. Usá coma o punto para decimales, sin separador de miles.</p>
      <div class="inbound-actions"><button class="btn" id="other-file">Otro archivo</button><button class="primary" id="load-review">Revisar importación</button></div>`);
    find('#load-sheet').value=index;find('#load-sheet').onchange=e=>{index=Number(e.target.value);map()};
    find('#load-header').value=header;find('#load-header').onchange=e=>{
      header=Number(e.target.value);
      for(const [key] of fields)columns[key]='';
      render();
    };
    host().querySelectorAll('[data-column]').forEach(el=>{
      el.value=columns[el.dataset.column];
      el.onchange=()=>{columns[el.dataset.column]=el.value;error('')};
    });
    find('#other-file').onclick=start;find('#load-review').onclick=validate;
  };
  const start=()=>{
    show('Importar productos',`<p>Cargá existencias sin descontar efectivo. Si pagaste a un proveedor, registrá una compra en su lugar para evitar sumar las unidades dos veces.</p>
      <label class="supply-file"><span class="btn">Elegir Excel o PDF con texto</span>
        <input id="load-file" type="file" accept=".xls,.xlsx,.pdf"></label>
      <small>Hasta 2 MB y 200 productos. Incluí código y cantidad. Para crear artículos, agregá nombre y precio de venta.</small>
      <div class="supply-impact"><strong>Probar con 10 productos</strong>
        <span>Planilla de reposición · 92 unidades</span>
        <button class="btn" id="sample-file">Usar planilla de ejemplo</button>
        <a href="/tuki/assets/Reposicion-Bebidas.xlsx" download>Descargar Excel de ejemplo</a></div>
        <p role="status"></p>`);
    const file=find('#load-file'),example=find('#sample-file');
    async function read(input){
      error('');file.disabled=example.disabled=true;
      find('[role=status]').textContent='Leyendo el archivo…';
      try{
        const source=input||await (async()=>{
          const response=await fetch('/tuki/assets/Reposicion-Bebidas.xlsx');
          if(!response.ok)throw Error('No se pudo abrir el ejemplo.');
          return response.blob();
        })();
        if(!source.size||source.size>2097152)throw Error('Usá un archivo de hasta 2 MB.');
        const bytes=new Uint8Array(await source.arrayBuffer());
        let binary='';
        for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        fileName=input?.name||'Reposicion-Bebidas.xlsx';
        const response=await api('/events/'+s.w.event.id+'/inventory/imports/extract','POST',{filename:fileName,data:btoa(binary),numericValues:true});
        if(!active()||!file.isConnected)return;
        tables=response.tables;index=0;
        if(!tables.length)throw Error('No se encontraron filas.');
        map();
      }catch(e){
        if(!active()||!file.isConnected)return;
        file.disabled=example.disabled=false;file.value='';
        find('[role=status]').textContent='';error(e.message);
      }
    }
    example.onclick=()=>read(null);
    file.onchange=()=>{if(file.files[0])read(file.files[0])};
  };
  start();
}
