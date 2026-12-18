// Solo el clúster de pruebas. Cada ejecución agrega movimientos auditables a dos vinos.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';

const env={...process.env};
assert(!env.VERCEL && !env.VERCEL_ENV && !env.TUKI_BEVERAGE_PREVIEW);
const url=new URL(env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:55439');
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
delete env.DATABASE_URL_UNPOOLED;
const db=new pg.Client({connectionString:env.DATABASE_URL});
const run='prueba-compras-'+randomUUID()+'-';
const purchase='/purchases',batch='/inventory/imports/confirm';
const origin='http://127.0.0.1:18996';
const key=()=>run+randomUUID();
let server,cookie,eventId;

async function start(trial){
  const context={...env,PORT:'18996',MORE_PRICE_ORIGIN:origin};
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
  assert([expected].flat().includes(response.status),path+' devolvió '+response.status+' en vez de '+expected+' '+(data.error||''));
  return data;
}
async function workspace(){
  const response=await fetch(origin+'/events/'+eventId+'/workspace',{headers:{cookie}});
  assert.equal(response.status,200);
  return response.json();
}

try{
  await db.connect();
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:'more_price_test',port:55439});
  ({eventId}=JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{env,encoding:'utf8',windowsHide:true})));
  await start(true);
  const auth=await fetch(origin+'/auth/preview-trial',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
  assert.equal(auth.status,200);
  assert.equal((await auth.json()).eventId,eventId);
  cookie=auth.headers.get('set-cookie').split(';')[0];
  const initial=await workspace();
  assert.equal(initial.event.role,'OPERATOR');
  const supplier=initial.drinks.suppliers.find(s=>s.id==='cava');
  assert(supplier?.supplierId);
  const [a,b]=['TB-BGTAN-750','TB-BGALB-750'].map(sku=>initial.products.find(p=>p.sku===sku));
  const account=initial.accounts.find(c=>c.currency==='UYU');
  const cents=value=>Math.round(Number(value)*100);
  const balance=cents(account.balance);
  assert(balance>=2000,'Faltan UYU 20 en la caja de prueba');
  const items=[{productId:a.id,quantity:'0.5',unitCost:'1.01'},{productId:b.id,quantity:'1.5',unitCost:'12.99'}];
  const cash={supplierId:supplier.supplierId,payment:'CASH',accountId:account.id,items};
  const transfer={supplierId:supplier.supplierId,payment:'TRANSFER',items};
  const stock={items:[{productId:a.id,quantity:'1.25'},{productId:b.id,quantity:'3'}]};
  const snapshot=async(deltaA,deltaB,expense,operations)=>{
    const w=await workspace();
    assert.equal(w.operations.length,initial.operations.length+operations);
    assert.equal(cents(w.accounts.find(c=>c.id===account.id).balance),balance-expense);
    for(const [original,delta] of [[a,deltaA],[b,deltaB]]){
      const product=w.products.find(p=>p.id===original.id);
      assert.equal(Number(product.quantity),Number(original.quantity)+delta);
      assert.equal(product.price,original.price);
    }
    return w;
  };

  for(const [path,body] of [[purchase,cash],[batch,stock]]){
    await post(path,body,401,key(),{session:null});
    await post(path,body,403,key(),{event:randomUUID()});
    await post(path,body,400,null);
    await post(path,{...body,items:[body.items[0],body.items[0]]},400);
    await post(path,{...body,items:[body.items[0],{...body.items[1],productId:randomUUID()}]},[404,409]);
  }
  await post(purchase,{...cash,supplierId:randomUUID()},[404,409]);
  await post(purchase,{...cash,accountId:randomUUID()},[404,409]);
  await post(purchase,{...cash,items:[items[0],{...items[1],unitCost:String(Math.ceil(balance/100)+1)}]},409);
  const fresh={sku:'QA-'+randomUUID().slice(0,8),name:'Vino de prueba',unitPrice:'12.30',quantity:'1'};
  await post(batch,{items:[fresh,fresh]},400);
  await post(batch,{items:[fresh,{...fresh,sku:a.sku}]},409);
  const leaked=await db.query("SELECT 1 FROM more_price.products WHERE upper(sku)=upper($1) OR upper(sku)=upper($2)",
    [fresh.sku,'~'+eventId+':'+fresh.sku]);
  assert.equal(leaked.rowCount,0,'Una importación rechazada dejó altas parciales');
  await snapshot(0,0,0,0);

  // Las dos líneas redondean por separado a 0,51 y 19,49. Un reenvío concurrente debe devolver la misma operación.
  const cashKey=key(),importKey=key();
  const [paid,same]=await Promise.all([post(purchase,cash,200,cashKey),post(purchase,cash,200,cashKey)]);
  assert(paid.operationId);
  assert.equal(paid.operationId,same.operationId);
  assert.equal(paid.supplierName,supplier.name);
  assert.equal(paid.payment,'CASH');
  assert.equal(cents(paid.total),2000);
  assert.equal((await post(purchase,{...cash,items:[items[1],{...items[0],quantity:'0.500'}]},200,cashKey)).operationId,paid.operationId);
  await post(purchase,{...cash,items:[items[0],{...items[1],unitCost:'13'}]},409,cashKey);
  await post(batch,stock,409,cashKey);
  const received=await snapshot(0.5,1.5,2000,1);
  const receipt=received.operations.find(o=>o.id===paid.operationId);
  assert.equal(receipt.type,'PURCHASE');
  assert.equal(receipt.cash.length,1);
  assert.equal(cents(receipt.cash[0].delta),-2000);
  assert.equal(receipt.stock.length,2);

  const wire=await post(purchase,transfer);
  assert.equal(wire.payment,'TRANSFER');
  assert.equal(cents(wire.total),2000);
  const transferred=await snapshot(1,3,2000,2);
  assert.equal(transferred.operations.find(o=>o.id===wire.operationId).cash.length,0);
  const [loaded,retry]=await Promise.all([post(batch,stock,200,importKey),post(batch,stock,200,importKey)]);
  assert(loaded.operationId);
  assert.equal(loaded.operationId,retry.operationId);
  assert.equal(loaded.count,2);
  assert.equal(loaded.created,0);
  assert.equal((await post(batch,{items:[stock.items[1],{...stock.items[0],quantity:'1.250'}]},200,importKey)).operationId,loaded.operationId);
  await post(batch,{items:[stock.items[0]]},409,importKey);
  const final=await snapshot(2.25,6,2000,3);
  const imported=final.operations.find(o=>o.id===loaded.operationId);
  assert.equal(imported.type,'STOCK_IMPORT');
  assert.equal(imported.stock.length,2);
  assert.equal(imported.cash.length,0);

  // El mismo operador fuera de Preview no adquiere permisos de administración.
  await stop();
  await start(false);
  assert.equal((await workspace()).event.role,'OPERATOR');
  await post(purchase,cash,403);
  await post(batch,stock,403);
  await snapshot(2.25,6,2000,3);
  const {rows:ops}=await db.query(`SELECT id,status FROM more_price.operations
    WHERE event_id=$1 AND idempotency_key LIKE $2`,[eventId,run+'%']);
  assert.deepEqual(ops.map(o=>o.id).sort(),[paid.operationId,wire.operationId,loaded.operationId].sort());
  assert(ops.every(o=>o.status==='CONFIRMED'));
  const {rows:audited}=await db.query(`SELECT entity_id AS id FROM more_price.audit_log
    WHERE event_id=$1 AND actor_user_id=$2 AND entity_id=ANY($3::uuid[])`,
    [eventId,initial.userId,ops.map(o=>o.id)]);
  assert.deepEqual(audited.map(o=>o.id).sort(),ops.map(o=>o.id).sort(),'Cada operación debe auditarse una sola vez');
  const {rows:ledger}=await db.query(`
    SELECT s.product_id AS id, s.quantity=sum(m.quantity_delta) AND s.version=max(m.sequence)
      AND bool_or(s.last_movement_id=m.id AND m.sequence=s.version AND s.quantity=m.quantity_after) AS reconciled
    FROM more_price.inventory_states s JOIN more_price.inventory_movements m USING (event_id,product_id)
    WHERE s.event_id=$1 AND s.product_id IN ($2,$3)
    GROUP BY s.product_id,s.quantity,s.version,s.last_movement_id
    UNION ALL
    SELECT s.account_id, s.balance=sum(m.amount_delta) AND s.version=max(m.sequence)
      AND bool_or(s.last_movement_id=m.id AND m.sequence=s.version AND s.balance=m.balance_after)
    FROM more_price.financial_states s JOIN more_price.financial_movements m USING (event_id,account_id)
    WHERE s.event_id=$1 AND s.account_id=$4
    GROUP BY s.account_id,s.balance,s.version,s.last_movement_id`,[eventId,a.id,b.id,account.id]);
  assert.equal(ledger.length,3);
  assert(ledger.every(row=>row.reconciled),'Los movimientos no concilian con los saldos');
  console.log('OK · compras e importación, permisos, reintentos concurrentes, stock y caja conciliados. Egreso único de UYU 20.');
}finally{
  if(cookie&&server&&!server.killed)await fetch(origin+'/auth/logout',{method:'POST',headers:{origin,cookie}}).catch(()=>{});
  await stop();
  await db.end();
}
