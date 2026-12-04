
import {parentPort,workerData} from 'node:worker_threads';
import * as XLSX from 'xlsx';

const MAX_ROWS=1001, MAX_COLUMNS=40;
function table(name, rows, warnings=[]) {
  if(rows.length>MAX_ROWS || rows.some(r=>r.length>MAX_COLUMNS))throw Error('Máximo 1000 filas y 40 columnas');
  return {name,rows,warnings};
}
async function extract() {
 const bytes=new Uint8Array(workerData.bytes);
 if(workerData.format==='pdf'){
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:bytes,isEvalSupported:false,useSystemFonts:false,disableFontFace:true});
  const doc=await task.promise;
  try{
   if(doc.numPages>20)throw Error('Máximo 20 páginas');
   const rows=[];
   for(let pageNumber=1;pageNumber<=doc.numPages;pageNumber++){
    const page=await doc.getPage(pageNumber);
    const content=await page.getTextContent();
    const lines=new Map();
    for(const item of content.items){
     if(!('str' in item)||!item.str.trim())continue;
     const y=Math.round(item.transform[5]/3)*3;
     const line=lines.get(y)||[];
     line.push({x:item.transform[4],text:item.str.trim()});
     lines.set(y,line);
    }
    for(const [,line] of [...lines].sort((a,b)=>b[0]-a[0])){
     rows.push(line.sort((a,b)=>a.x-b.x).map(x=>x.text));
     if(rows.length>MAX_ROWS)throw Error('Máximo 1000 filas');
    }
    page.cleanup();
   }
   if(!rows.length)throw Error('El PDF no tiene texto extraíble. Requiere OCR o un archivo Excel');
   return [table('PDF',rows,['Revisá las columnas extraídas: el PDF puede separar una descripción en varias celdas.'])];
  }finally{await task.destroy();}
 }
 const book=XLSX.read(bytes,{type:'array',cellFormula:true,cellText:true,sheetRows:MAX_ROWS+1});
 if(book.SheetNames.length>10)throw Error('Máximo 10 hojas');
 return book.SheetNames.map(name=>{
  const sheet=book.Sheets[name];
  const range=XLSX.utils.decode_range(sheet['!fullref']||sheet['!ref']||'A1');
  const height=range.e.r-range.s.r+1,width=range.e.c-range.s.c+1;
  if(height>MAX_ROWS || width>MAX_COLUMNS)throw Error('La hoja abarca '+height+' filas (incluido el encabezado) y '+width+' columnas. Máximo 1000 filas de datos y 40 columnas por hoja');
  for(const [address,cell] of Object.entries(sheet)){
   if(!address.startsWith('!') && (cell.f || cell.t==='e'))throw Error('La hoja contiene fórmulas o errores. Exportá valores antes de importar');
  }
  return table(name,XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:'',blankrows:true}));
 }).filter(t=>t.rows.length);
}
try{parentPort.postMessage({tables:await extract()});}
catch(e){parentPort.postMessage({error:e instanceof Error?e.message:'No se pudo leer el documento'});}
