// Solo para el clúster local de pruebas. No intervenir turnos abiertos por otro proceso.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';

const env={...process.env};
assert(!env.VERCEL && !env.VERCEL_ENV && !env.TUKI_BEVERAGE_PREVIEW);
assert.equal(env.PGHOST,'127.0.0.1');
assert.equal(env.PGPORT,'55439');
assert.equal(env.PGDATABASE,'more_price_test');
const url=new URL(env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:55439');
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
delete env.DATABASE_URL_UNPOOLED;
delete env.TUKI_SHIFT_EVENT;
delete env.MORE_PRICE_HTTP_DATABASE_URL;
const db=new pg.Client({connectionString:env.DATABASE_URL});
const prefix='prueba-reintegros-'+randomUUID()+'-';
const key=()=>prefix+randomUUID();
const origin='http://127.0.0.1:19021';
const shifts='/cash-shifts',sales='/sales/cash',purchases='/purchases';
let server,cookie,eventId,trial=false;

async function start(enableTrial){
  trial=enableTrial;
  const context={...env,PORT:'19021',MORE_PRICE_ORIGIN:origin,TUKI_SHIFT_EVENT:eventId};
  delete context.TUKI_PREVIEW_TRIAL_EVENT;
  if(trial)Object.assign(context,{VERCEL_ENV:'preview',TUKI_PREVIEW_TRIAL_EVENT:eventId});
  server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{
    env:context,stdio:['ignore','pipe','inherit'],windowsHide:true
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor no disponible')})]);
}
async function stop(){
  if(!server||server.exitCode!==null||server.signalCode!==null)return;
  const exited=once(server,'exit');
  server.kill();
  await exited;
}
async function post(path,body,expected=200,id=key(),{session=cookie,event=eventId}={}){
  const headers={origin,'content-type':'application/json'};
  if(session)headers.cookie=session;
  if(id)headers['idempotency-key']=id;
  const response=await fetch(origin+'/events/'+event+path,{
    method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
  });
  const data=await response.json();
  assert([expected].flat().includes(response.status),
    path+' '+(body.action||'')+' devolvió '+response.status+' en lugar de '+expected+' '+(data.error||''));
  return {status:response.status,data};
}
async function workspace(){
  const response=await fetch(origin+'/events/'+eventId+'/workspace',{headers:{cookie}});
  assert.equal(response.status,200);
  return response.json();
}
async function openRows(){
  const {rows}=await db.query(`SELECT o.id,o.idempotency_key AS key FROM more_price.operations o
    JOIN more_price.events e ON e.id=o.event_id
    WHERE e.code='TUKI-BEBIDAS-V1' AND o.type='CASH_OPEN' AND o.status='CONFIRMED'
      AND NOT EXISTS (SELECT 1 FROM more_price.operations c WHERE c.event_id=o.event_id
        AND c.type='CASH_CLOSE' AND c.status='CONFIRMED'
        AND CASE WHEN c.notes IS JSON OBJECT THEN c.notes::jsonb->>'shiftId' END=o.id::text)`);
  return rows;
}
const scale=10000n;
function units(value){
  const match=/^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(String(value));
  assert(match,'Importe inválido');
  return BigInt(match[1]+match[2]+(match[3]||'').padEnd(4,'0'));
}
function money(n){return String(n/scale)+'.'+String(n%scale).padStart(4,'0')}
async function race(left,right){
  const responses=await Promise.all([left,right]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409],'Solo una operación puede confirmarse');
  return responses;
}

try{
  await db.connect();
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:'more_price_test',port:55439});
  assert.equal((await openRows()).length,0,'Turno local abierto. Se detuvo la prueba sin modificarlo.');
  ({eventId}=JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{env,encoding:'utf8',windowsHide:true})));
  await start(true);
  const auth=await fetch(origin+'/auth/preview-trial',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
  assert.equal(auth.status,200);
  assert.equal((await auth.json()).eventId,eventId);
  cookie=auth.headers.get('set-cookie').split(';')[0];
  const initial=await workspace();
  assert.equal(initial.event.role,'OPERATOR');
  const account=initial.accounts.find(c=>c.currency==='UYU');
  const accountId=account.id;
  const product=initial.products.find(p=>p.sku==='TB-CCO-600');
  const productId=product.id,price=units(product.price),baseline=units(account.balance);
  assert(price>0n&&Number(product.quantity)>=3);
  const current=w=>w.accounts.find(a=>a.id===accountId);
  const check=async(delta,missing)=>{
    const w=await workspace();
    assert.equal(units(current(w).balance),baseline+delta,'Caja');
    assert.equal(Number(w.products.find(p=>p.id===productId).quantity),Number(product.quantity)-missing,'Stock');
    return w;
  };
  const turn=async(action,shiftId,amount)=>{
    const w=await workspace(),{balance,version}=current(w);
    return {action,accountId,version,amount:amount??balance,reason:'Prueba local de devoluciones',
      ...(action==='OPEN'?{previousCloseId:w.operations.find(o=>o.type==='CASH_CLOSE'&&o.shift?.accountId===accountId)?.id??null}:{shiftId})};
  };
  const open=async()=>(await post(shifts,await turn('OPEN'))).data.shiftId;
  const sell=async(quantity,shiftId)=>(await post(sales,{accountId,currency:'UYU',shiftId,
    amount:money(price*BigInt(quantity)),items:[{productId,quantity:String(quantity)}]})).data;
  const path=sale=>'/sales/'+sale.saleId+'/refunds';
  const correction=(kind,quantity,previousCount=0,restock=true)=>({
    kind,shiftId,accountId,previousCount,reason:'Control de reintegro de prueba',amount:money(price*BigInt(quantity)),
    items:[{productId,quantity:String(quantity),restock}]
  });
  const confirmed=[];
  function inspect(data,sale,body,full){
    assert.equal(data.saleId,sale.saleId);
    assert.equal(data.originalId,sale.operationId);
    for(const k of ['kind','shiftId','accountId','reason'])assert.equal(data[k],body[k]);
    assert.equal(data.full,full);
    assert.equal(units(data.amount),units(body.amount));
    const [item]=data.items;
    assert.equal(item.productId,productId);
    assert.equal(item.restock,body.items[0].restock);
    assert.equal(Number(item.quantity),Number(body.items[0].quantity));
    assert.equal(units(item.price),price);
    assert.equal(units(item.amount),units(body.amount));
    confirmed.push(data);
  }

  // El comprobante y los movimientos del turno A deben permanecer intactos tras las correcciones.
  let shiftId=await open();
  const first=await sell(3,shiftId),route=path(first),old=correction('RETURN',1);
  const closeA=(await post(shifts,await turn('CLOSE',shiftId))).data;
  const snapshot=async()=> (await db.query(`SELECT o.*,to_jsonb(s) AS sale,to_jsonb(p) AS payment,
      to_jsonb(i) AS item,to_jsonb(m) AS cash,to_jsonb(v) AS stock
    FROM more_price.operations o LEFT JOIN more_price.sales s ON s.operation_id=o.id
    LEFT JOIN more_price.payments p ON p.operation_id=o.id LEFT JOIN more_price.sale_items i ON i.sale_id=s.id
    LEFT JOIN more_price.financial_movements m ON m.operation_id=o.id
    LEFT JOIN more_price.inventory_movements v ON v.operation_id=o.id
    WHERE o.event_id=$1 AND o.id=ANY($2::uuid[]) ORDER BY o.id`,
    [eventId,[old.shiftId,first.operationId,closeA.operationId]])).rows;
  const immutable=await snapshot();
  assert.equal(immutable.length,3);
  await post(route,old,409);
  await check(3n*price,3);

  shiftId=await open();
  const partial=correction('RETURN',1);
  const before=await workspace();
  await post(route,old,409);
  await post(route,partial,401,key(),{session:null});
  await post(route,partial,403,key(),{event:randomUUID()});
  await post(route,partial,400,null);
  await post(route,{...partial,reason:'  '},400);
  await post(route,{...partial,accountId:randomUUID()},409);
  await post(route,{...partial,items:[...partial.items,...partial.items]},400);
  await post(route,{...partial,amount:money(price+1n)},409);
  await post(route,correction('RETURN',4),409);
  await post(route,correction('VOID',1,0,false),400);
  assert.deepEqual(await workspace(),before);

  const all=money(baseline+3n*price);
  await post(shifts,await turn('OUT',shiftId,all));
  await post(route,partial,409);
  await check(-baseline,3);
  await post(shifts,await turn('IN',shiftId,all));
  const replayKey=key();
  const [left,right]=await Promise.all([post(route,partial,200,replayKey),post(route,partial,200,replayKey)]);
  assert.deepEqual(left.data,right.data);
  inspect(left.data,first,partial,false);
  await post(route,{...partial,reason:'Otra solicitud'},409,replayKey);
  await post(route,partial,409); // Todavía queda cantidad, pero previousCount es viejo.
  await post(route,correction('RETURN',3,1),409);
  await check(2n*price,2);
  const remainder=correction('VOID',2,1);
  const competitors=await race(post(route,remainder,[200,409]),post(route,remainder,[200,409]));
  inspect(competitors.find(r=>r.status===200).data,first,remainder,true);
  await post(route,correction('RETURN',1,2),409);
  await check(0n,0);

  // Cantidades con tres decimales y clases de corrección combinadas en una venta nueva.
  const split=await sell(1,shiftId);
  const part=(price*333n+500n)/1000n;
  for(const [kind,quantity,amount,count] of [['VOID','0.333',part,0],['RETURN','0.667',price-part,1]]){
    const body=correction(kind,1,count);
    body.items[0].quantity=quantity;
    body.amount=money(amount);
    inspect((await post(path(split),body)).data,split,body,count===1);
  }
  await check(0n,0);

  // Una devolución no apta devuelve el dinero pero no repone stock vendible.
  const damaged=await sell(1,shiftId),discard=correction('RETURN',1,0,false);
  inspect((await post(path(damaged),discard)).data,damaged,discard,true);
  await check(0n,1);
  const supplierId=initial.drinks.suppliers.find(s=>s.id==='coca').supplierId;
  await post(purchases,{supplierId,payment:'TRANSFER',items:[{productId,quantity:'1',unitCost:'63'}]});
  await check(0n,0);

  // Si el cierre gana se recupera la corrección en un turno nuevo.
  const last=await sell(1,shiftId),voidAll=correction('VOID',1);
  const [refund]=await race(post(path(last),voidAll,[200,409]),post(shifts,await turn('CLOSE',shiftId),[200,409]));
  if(refund.status===409){
    shiftId=await open();
    voidAll.shiftId=shiftId;
    inspect((await post(path(last),voidAll)).data,last,voidAll,true);
  }else inspect(refund.data,last,voidAll,true);
  await post(shifts,await turn('CLOSE',shiftId));
  assert.deepEqual((await post(route,partial,200,replayKey)).data,left.data);
  const final=await check(0n,0);
  assert.deepEqual(await snapshot(),immutable);
  assert.equal((await openRows()).length,0);
  for(const {operationId,...notes} of confirmed){
    const op=final.operations.find(o=>o.id===operationId);
    assert.equal(op.type,'SALE_'+notes.kind);
    assert.deepEqual(op.refund,notes);
    assert.equal(op.cash.length,1);
    assert.equal(units(op.cash[0].delta),-units(notes.amount));
    assert.equal(op.stock.length,notes.items[0].restock?1:0);
    if(op.stock.length)assert.equal(Number(op.stock[0].delta),Number(notes.items[0].quantity));
  }
  const {rows}=await db.query(`SELECT o.id,o.reverses_operation_id AS original FROM more_price.operations o
    JOIN more_price.audit_log a ON a.event_id=o.event_id AND a.entity_id=o.id AND a.actor_user_id=$2
    WHERE o.event_id=$1 AND o.reverses_operation_id=ANY($3::uuid[])`,
    [eventId,initial.userId,[first.operationId,split.operationId,damaged.operationId,last.operationId]]);
  assert.deepEqual(rows.sort((a,b)=>a.id.localeCompare(b.id)),
    confirmed.map(o=>({id:o.operationId,original:o.originalId})).sort((a,b)=>a.id.localeCompare(b.id)));
  await stop();
  await start(false);
  await post(route,partial,403);
  console.log('OK · devoluciones y anulaciones, permisos, reintentos, carreras, auditoría y turno anterior intacto. Saldo y stock restituidos.');
}finally{
  if(cookie&&server&&!server.killed){
    try{
      // Ante una aserción fallida solo cerrar una apertura de esta ejecución, sin ajustar el saldo.
      const mine=(await openRows()).filter(r=>r.key.startsWith(prefix));
      for(const row of mine){
        if(!trial){await stop();await start(true)}
        const w=await workspace();
        const accountId=w.operations.find(o=>o.id===row.id).shift.accountId;
        const account=w.accounts.find(a=>a.id===accountId);
        await post(shifts,{action:'CLOSE',accountId,shiftId:row.id,version:String(account.version),amount:account.balance});
      }
    }catch(error){console.error('Revisá el cierre del turno local de prueba',error.message)}
    await fetch(origin+'/auth/logout',{method:'POST',headers:{origin,cookie}}).catch(()=>{});
  }
  await stop();
  await db.end();
}
