
import {esc} from './views.js';
const activeImports = new Map();
export function openImport({event,userId,api,detail,reload}) {
 const key='mp-import:'+userId+':'+event;
 if(activeImports.has(key))return activeImports.get(key)();
 let tables=[], current=0, revision=0, body;
 let pending=JSON.parse(sessionStorage.getItem(key)||'null');
 let busy=false;
 const host=()=>document.querySelector('#detail-content');
 const save=()=>sessionStorage.setItem(key,JSON.stringify(pending));
 function visible(){return body?.isConnected && body.closest('dialog')?.open;}
 function status(message){if(visible())body.previousElementSibling.textContent=message;}
 function show() {
  revision++;
  detail('<h2>Importar inventario</h2><p>Las cantidades se suman al stock existente. Revisá códigos, columnas y cantidades antes de confirmar.</p>'+
   '<p role="status"></p><div id="import-body"></div>');
  body=host().querySelector('#import-body');
  if(pending){
   body.innerHTML='<p>Ingresos confirmados: '+pending.done.length+' de '+pending.items.length+'</p><p>'+esc(pending.filename)+'</p><button class="btn" id="import-resume">Recuperar y continuar</button>';
   body.querySelector('button').onclick=commit;
   body.querySelector('button').disabled=busy;
   return;
  }
  body.innerHTML='<label>Archivo XLS, XLSX o PDF (hasta 2 MB)<input type="file" id="import-file" accept=".xls,.xlsx,.pdf"></label><div id="import-table"></div>';
  body.querySelector('input').onchange=async e=>{
   const request=++revision;
   tables=[];body.querySelector('#import-table').replaceChildren();status('');
   const file=e.target.files[0];if(!file)return;
   if(file.size>2*1024*1024){status('Máximo 2 MB');return;}
   status('Leyendo documento…');
   try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
    const result=await api('/events/'+event+'/inventory/imports/extract','POST',{filename:file.name,data:btoa(binary)});
    if(request!==revision||!visible())return;
    tables=result.tables;current=0;
    if(!tables.length)throw Error('El archivo no contiene tablas');
    renderTable(file.name);status('');
   }catch(error){if(request===revision)status(error.message);}
  };
 }
 function renderTable(filename){
  revision++;status('');
  const container=host().querySelector('#import-table');
  const table=tables[current],headers=table.rows[0]||[];
  const options='<option value="">Sin asignar</option>'+headers.map((h,i)=>'<option value="'+i+'">'+esc(h||'Columna '+(i+1))+'</option>').join('');
  container.innerHTML='<label>Hoja<select id="import-sheet">'+tables.map((t,i)=>'<option value="'+i+'" '+(i===current?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label>'+
   table.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+
   '<p>La primera fila se usa como encabezado. Revisá los separadores decimales; 1.234 se interpreta como 1,234 unidades.</p>'+
   '<form id="import-map">'+[['sku','Código'],['quantity','Cantidad'],['name','Descripción'],['unitPrice','Precio informativo']].map(([k,label])=>'<label>'+label+'<select name="'+k+'">'+options+'</select></label>').join('')+
   '<button class="btn">Validar y previsualizar</button></form><div id="import-preview"></div>';
  container.querySelector('#import-sheet').onchange=e=>{current=Number(e.target.value);renderTable(filename);};
  const form=container.querySelector('form');
  const resultPanel=container.querySelector('#import-preview');
  form.onchange=()=>{
   revision++;resultPanel.replaceChildren();status('');
   form.querySelector('button').disabled=false;
  };
  form.onsubmit=async e=>{
   e.preventDefault();e.stopPropagation();
   const request=++revision;
   resultPanel.replaceChildren();status('Validando filas…');
   form.querySelector('button').disabled=true;
   const mapping={};
   for(const [k,v] of new FormData(e.target))if(v!=='')mapping[k]=headers[Number(v)];
   try{
    const preview=await api('/events/'+event+'/inventory/imports/preview','POST',{headers,rows:table.rows.slice(1),mapping});
    if(request!==revision||!visible())return;
    const rows=[...preview.importable,...preview.observed,...preview.rejected].sort((a,b)=>a.row-b.row);
    host().querySelector('#import-preview').innerHTML='<p>'+preview.summary.importable+' importables · '+preview.summary.observed+' observadas · '+preview.summary.rejected+' rechazadas</p>'+
     '<div style="max-height:300px;overflow:auto"><table><thead><tr><th>Fila</th><th>Código</th><th>Cantidad</th><th>Observaciones</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.row+'</td><td>'+esc(r.sku)+'</td><td>'+esc(r.quantity)+'</td><td>'+esc(r.codes.join(', ')||'Importable')+'</td></tr>').join('')+'</tbody></table></div>'+
     '<p>Solo se ingresarán las filas importables. Cada ingreso se confirma individualmente y conserva su historial.</p><button class="btn" id="import-confirm" '+(!preview.importable.length?'disabled':'')+'>Confirmar ingresos</button>';
    host().querySelector('#import-confirm').onclick=()=>{
     if(pending||request!==revision||!visible())return;
     pending={filename,summary:preview.summary,items:preview.importable.map(r=>({productId:r.productId,quantity:r.quantity,key:crypto.randomUUID()})),done:[]};
     save();show();commit();
    };
    status('');
   }catch(error){if(request===revision)status(error.message);}
   finally{if(request===revision)form.querySelector('button').disabled=false;}
  };
 }
 async function commit(){
  if(busy||!pending)return;busy=true;
  activeImports.set(key,show);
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
   sessionStorage.removeItem(key);pending=null;
   activeImports.delete(key);
   await reload();
   if(visible())detail('<h2>Importación terminada</h2><p>'+total+' ingresos confirmados · '+summary.observed+' observados · '+summary.rejected+' rechazados.</p>');
  }catch(error){status(error.message+' Los ingresos confirmados se conservan. Recuperá la operación desde Importar en esta misma pestaña.');}
  finally{busy=false;if(activeImports.get(key)===show)activeImports.delete(key);const button=body.querySelector('#import-resume');if(button)button.disabled=false;}
 }
 show();
}
