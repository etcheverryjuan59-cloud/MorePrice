
import {esc,n} from './views.js';
const reasons={
 SKU_VACIO:'Falta el código', CANTIDAD_INVALIDA:'La cantidad debe ser numérica',
 CANTIDAD_NO_POSITIVA:'La cantidad debe ser mayor que cero', PRECIO_INVALIDO:'Revisá la columna de precio',
 PRODUCTO_NUEVO_SIN_DESCRIPCION:'Falta la descripción de un producto nuevo',
 SKU_DUPLICADO_EN_ARCHIVO:'Código repetido en el archivo', PRODUCTO_NO_EXISTE_EN_CATALOGO:'Producto ausente del catálogo',
 PRODUCTO_INACTIVO:'Producto inactivo', PRODUCTO_NO_ASIGNADO_AL_EVENTO:'Producto sin asignar al evento',
 PRODUCTO_INACTIVO_EN_EVENTO:'Producto inactivo en este evento', DESCRIPCION_DIFERENTE_DEL_CATALOGO:'La descripción difiere del catálogo'
};
export function openImport({event,userId,api,detail,reload}) {
 const key='mp-import:'+userId+':'+event;
 let tables=[], current=0, preview=null;
 let pending=JSON.parse(sessionStorage.getItem(key)||'null');
 let busy=false;
 const host=()=>document.querySelector('#detail-content');
 const save=()=>sessionStorage.setItem(key,JSON.stringify(pending));
 function status(message){host().querySelector('[role=status]').textContent=message;}
 function show() {
  detail('<h2>Reponer stock desde archivo</h2><p>Sumá unidades a productos ya habilitados en este evento. Revisá la vista previa antes de confirmar.</p>'+
   '<p role="status"></p><div id="import-body"></div>');
  const body=host().querySelector('#import-body');
  if(pending){
   body.innerHTML='<p>Ingresos confirmados: '+pending.done.length+' de '+pending.items.length+'</p><p>'+esc(pending.filename)+'</p><button class="btn" id="import-resume">Recuperar y continuar</button>';
   body.querySelector('button').onclick=commit;
   return;
  }
  body.innerHTML='<label>Archivo XLS, XLSX o PDF (hasta 2 MB)<input type="file" id="import-file" accept=".xls,.xlsx,.pdf"></label><div id="import-table"></div>';
  body.querySelector('input').onchange=async e=>{
   const file=e.target.files[0];if(!file)return;
   const input=e.target;
   input.value='';tables=[];preview=null;
   body.querySelector('#import-table').replaceChildren();
   if(file.size>2*1024*1024){status('Máximo 2 MB');return;}
   input.disabled=true;status('Leyendo '+file.name+'…');
   try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
    const result=await api('/events/'+event+'/inventory/imports/extract','POST',{filename:file.name,data:btoa(binary)});
    if(!body.isConnected)return;
    tables=result.tables;current=0;preview=null;
    if(!tables.length)throw Error('El archivo no contiene tablas');
    renderTable(file.name);status('');
   }catch(error){if(body.isConnected)status(file.name+' · '+error.message+(/1000 filas/.test(error.message)?'. Dividí la hoja o quitá las columnas sobrantes y volvé a elegir el archivo.':''));}
   finally{input.disabled=false;}
  };
 }
 function renderTable(filename){
  const container=host().querySelector('#import-table');
  const table=tables[current],headers=table.rows[0]||[];
  const options='<option value="">Sin asignar</option>'+headers.map((h,i)=>'<option value="'+i+'">'+esc(h||'Columna '+(i+1))+'</option>').join('');
  container.innerHTML='<p>'+esc(filename)+'</p><label>Hoja<select id="import-sheet">'+tables.map((t,i)=>'<option value="'+i+'" '+(i===current?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label>'+
   table.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+
   '<p>La primera fila se usa como encabezado. Revisá los separadores decimales; 1.234 se interpreta como 1,234 unidades.</p>'+
   '<form id="import-map">'+[['sku','Código'],['quantity','Cantidad'],['name','Descripción'],['unitPrice','Precio informativo']].map(([k,label])=>'<label>'+label+'<select name="'+k+'" aria-describedby="sample-'+k+'">'+options+'</select><small id="sample-'+k+'" aria-live="polite"></small></label>').join('')+
   '<button class="btn">Validar y previsualizar</button></form><div id="import-preview"></div>';
  container.querySelector('#import-sheet').onchange=e=>{current=Number(e.target.value);renderTable(filename);};
  const form=container.querySelector('form'), output=container.querySelector('#import-preview');
  let version=0;
  form.onchange=e=>{
   version++;preview=null;output.replaceChildren();status('');
   const select=e.target;
   const samples=select.value===''?[]:table.rows.slice(1).map(row=>row[Number(select.value)]).filter(value=>String(value??'').trim()).slice(0,3);
   let hint=samples.length?'Ejemplos: '+samples.join(' · '):'';
   if(select.name==='unitPrice' && samples.length && samples.every(v=>/^(s[ií]|no)$/i.test(String(v).trim())))hint+=' — Elegí la columna que contiene el importe.';
   form.querySelector('#sample-'+select.name).textContent=hint;
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   const request=++version;output.replaceChildren();preview=null;status('Validando filas…');
   const mapping={};
   for(const [k,v] of new FormData(e.target))if(v!=='')mapping[k]=headers[Number(v)];
   try{
    const result=await api('/events/'+event+'/inventory/imports/preview','POST',{headers,rows:table.rows.slice(1),mapping});
    if(!form.isConnected||request!==version)return;
    preview=result;
    const rows=[...preview.importable,...preview.observed,...preview.rejected].sort((a,b)=>a.row-b.row);
    const groups=new Map();
    for(const row of rows){
     const blank=table.rows[row.row-1]?.every(v=>!String(v??'').trim());
     for(const reason of blank?['Fila vacía']:row.codes.map(code=>reasons[code]||code))groups.set(reason,(groups.get(reason)||0)+1);
    }
    output.innerHTML='<p><strong>'+preview.summary.importable+' importables</strong> · '+preview.summary.observed+' observadas · '+preview.summary.rejected+' rechazadas</p>'+
     (groups.size?'<ul>'+Array.from(groups,([reason,count])=>'<li>'+esc(reason)+' ('+count+')</li>').join('')+'</ul>':'')+
     '<details><summary>Ver detalle por fila</summary><div style="max-height:300px;overflow:auto"></div></details>'+
     (preview.importable.length?'':'<p>No hay ingresos listos para confirmar. <button type="button" class="linkbtn" data-review>Revisar columnas</button></p>')+
     '<button class="btn" id="import-confirm" '+(!preview.importable.length?'disabled':'')+'>Confirmar ingreso de '+n(preview.summary.quantityTotal)+' unidades</button>';
    const details=output.querySelector('details');
    details.ontoggle=()=>{
     const target=details.querySelector('div');
     if(!details.open||target.childElementCount)return;
     target.innerHTML='<table><thead><tr><th>Fila</th><th>Código</th><th>Cantidad leída</th><th>Resultado</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.row+'</td><td>'+esc(r.sku)+'</td><td>'+esc(table.rows[r.row-1]?.[headers.indexOf(mapping.quantity)])+'</td><td>'+esc(r.codes.map(code=>reasons[code]||code).join(' · ')||'Importable')+'</td></tr>').join('')+'</tbody></table>';
    };
    const review=output.querySelector('[data-review]');
    if(review)review.onclick=()=>form.elements.sku.focus();
    host().querySelector('#import-confirm').onclick=()=>{
     if(pending)return;
     pending={filename,summary:preview.summary,items:preview.importable.map(r=>({productId:r.productId,sku:r.sku,quantity:r.quantity,key:crypto.randomUUID()})),done:[]};
     save();show();commit();
    };
    status('');
   }catch(error){if(form.isConnected&&request===version)status(error.message);}
  };
 }
 async function commit(){
  if(busy)return;busy=true;
  host().querySelector('#import-resume').disabled=true;
  try{
   for(let i=pending.done.length;i<pending.items.length;i++){
    const item=pending.items[i];
    status('Confirmando ingreso '+(i+1)+' de '+pending.items.length+'…');
    const receipt=await api('/events/'+event+'/inventory/receipts','POST',{
     productId:item.productId,quantity:item.quantity,reason:'Importación de inventario: '+pending.filename.slice(0,180),
    },item.key);
    pending.done.push(receipt);save();
   }
   const total=pending.done.length,summary=pending.summary;
   const movements=pending.done.map((receipt,i)=>receipt.quantityBefore!=null && receipt.quantityAfter!=null
     ? '<li>'+esc(pending.items[i].sku||'Producto')+': '+n(receipt.quantityBefore)+' → '+n(receipt.quantityAfter)+' unidades (+'+n(pending.items[i].quantity)+')</li>' : '').join('');
   sessionStorage.removeItem(key);pending=null;
   await reload();
   detail('<h2>Importación terminada</h2><p>'+total+' ingresos confirmados · '+summary.observed+' observados · '+summary.rejected+' rechazados.</p>'+(movements?'<details><summary>Ver cambios de stock</summary><ul>'+movements+'</ul></details>':''));
  }catch(error){status(error.message+' Los ingresos confirmados se conservan. Recuperá la operación desde Importar en esta misma pestaña.');}
  finally{busy=false;const button=host().querySelector('#import-resume');if(button)button.disabled=false;}
 }
 show();
}
