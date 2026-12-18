
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, uuid, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';
import { extractDocument } from './import-document.ts';
import { visibleSku } from './purchases-import.ts';
import { classifyImport, mapImportTable, type ImportMapping, type CatalogEntry } from './import-engine.ts';

export function createImportHandler(options: {
 pool:DatabasePool; authenticate(request:IncomingMessage):Promise<string|null>; onError?(error:unknown):void;
}) {
 let readers=0;
 return async (request:IncomingMessage,response:ServerResponse)=>{
  try{
   if(request.method!=='POST'){response.setHeader('Allow','POST');throw new SaleError(405,'Método no permitido');}
   const actor=await options.authenticate(request);
   if(!actor)throw new SaleError(401,'Autenticación requerida');
   const event=uuid((request.url??'').split('/')[2]);
   const extract=(request.url??'').split('?')[0].endsWith('/extract');
   const trial=extract && process.env.VERCEL_ENV==='preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT===event;
   const db=await options.pool.connect();
   let body:Record<string,unknown>;
   let catalog:Record<string,unknown>[];
   try{
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const access=await db.query(`SELECT 1 FROM more_price.event_users eu JOIN more_price.events e ON e.id=eu.event_id
      JOIN more_price.users u ON u.id=eu.user_id WHERE eu.event_id=$1 AND eu.user_id=$2
      AND (eu.role='ADMIN' OR ($3::boolean AND eu.role='OPERATOR' AND e.code='TUKI-BEBIDAS-V1' AND e.status='ACTIVE'))
      AND u.status='ACTIVE' AND e.status NOT IN ('CLOSED','CANCELLED')`,[event,actor,trial]);
    if(!access.rows.length)throw new SaleError(403,'Se requiere administración de un evento abierto');
    // Read the upload after authorization, outside the read transaction.
    catalog=extract?[]:(await db.query(`SELECT p.id,p.sku,p.name,p.status,ep.status AS event_status FROM more_price.products p
      LEFT JOIN more_price.event_products ep ON ep.product_id=p.id AND ep.event_id=$1
      WHERE p.sku IS NOT NULL AND (p.sku !~* '^~[a-f0-9-]{36}:' OR ep.event_id IS NOT NULL)`,[event])).rows;
    await db.query('COMMIT');
   }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
   body=await readBody(request,3*1024*1024);
   if(extract){
    if(typeof body.filename!=='string'||typeof body.data!=='string'||! /^[A-Za-z0-9+/]*={0,2}$/.test(body.data))throw new SaleError(400,'Archivo inválido');
    if(readers>=2)throw new SaleError(429,'Hay documentos en lectura. Reintentá en unos segundos');
    readers++;
    try{reply(response,200,{tables:await extractDocument(body.filename,Buffer.from(body.data,'base64'),body.numericValues===true)});}
    finally{readers--;}
    return;
   }
   if(!Array.isArray(body.headers)||body.headers.length>40||!Array.isArray(body.rows)||body.rows.length>1000||!body.mapping||typeof body.mapping!=='object')throw new SaleError(400,'Tabla o mapeo inválido');
   const entries=new Map<string,CatalogEntry>();
   const duplicates=new Set<string>();
   for(const row of catalog){
    const sku=visibleSku(event,String(row.sku)).trim().replace(/\s+/g,' ').toUpperCase();
    if(entries.has(sku))duplicates.add(sku);
    entries.set(sku,{productId:String(row.id),name:String(row.name),status:String(row.status),inEvent:row.event_status!==null,eventStatus:String(row.event_status)});
   }
   let rows;
   try{rows=mapImportTable(body.headers as string[],body.rows as unknown[][],body.mapping as ImportMapping);}
   catch(e){throw new SaleError(400,e instanceof Error?e.message:'Mapeo inválido');}
   if(rows.some(row=>duplicates.has(row.sku.trim().replace(/\s+/g,' ').toUpperCase())))throw new SaleError(409,'Hay códigos ambiguos en el catálogo. Corregí los códigos antes de importar');
   reply(response,200,classifyImport(rows,sku=>entries.get(sku)));
  }catch(e){
   if(e instanceof SaleError){if(e.status===413)response.setHeader('Connection','close');reply(response,e.status,{error:e.message});}
   else{options.onError?.(e);reply(response,500,{error:'No se pudo preparar la importación'});}
  }
 };
}
