
import { Worker } from 'node:worker_threads';
import { SaleError } from './cash-sale.ts';
export type ExtractedTable = {name:string;rows:string[][];warnings:string[]};
export async function extractDocument(filename: string, bytes: Buffer, numericValues=false): Promise<ExtractedTable[]> {
 const format=filename.split('.').pop()?.toLowerCase();
 if(!format || !['xls','xlsx','pdf'].includes(format))throw new SaleError(415,'Usá XLS, XLSX o PDF');
 if(!bytes.length || bytes.length>2*1024*1024)throw new SaleError(413,'El archivo debe contener hasta 2 MB');
 const valid=format==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':
  format==='xlsx'?bytes.subarray(0,2).toString()==='PK':bytes.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1';
 if(!valid)throw new SaleError(400,'El contenido no coincide con el formato');
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./import-worker.mjs',import.meta.url),{workerData:{format,bytes,numericValues},
   resourceLimits:{maxOldGenerationSizeMb:128},stdout:true,stderr:true});
  // Separar la carga de la biblioteca del límite de lectura del archivo.
  const timeout=()=>{
   void worker.terminate();
   reject(new SaleError(422,'El documento excedió el tiempo de lectura'));
  };
  let timer=setTimeout(timeout,30000);
  worker.on('message',message=>{
   if(message.ready){
    clearTimeout(timer);
    timer=setTimeout(timeout,10000);
    return;
   }
   clearTimeout(timer);void worker.terminate();
   if(message.error)reject(new SaleError(422,message.error));else resolve(message.tables);
  });
  worker.once('error',()=>{clearTimeout(timer);reject(new SaleError(422,'No se pudo leer el documento'));});
  worker.once('exit',code=>{clearTimeout(timer);if(code!==0)reject(new SaleError(422,'La lectura del documento se interrumpió'));});
 });
}
