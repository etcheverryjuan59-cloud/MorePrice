// Prueba local en serie. Registra compras de vino y salda únicamente las de esta ejecución.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';
import '../public/tuki/drinks.js';

const env={...process.env};
assert(!env.VERCEL && !env.VERCEL_ENV && !env.TUKI_BEVERAGE_PREVIEW);
const url=new URL(env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:55439');
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
delete env.DATABASE_URL_UNPOOLED;
const db=new pg.Client({connectionString:env.DATABASE_URL});
const prefix='prueba-proveedor-'+randomUUID()+'-';
const key=()=>prefix+randomUUID();
const origin='http://127.0.0.1:19012';
const purchases='/purchases',payments='/supplier-payments';
let server,cookie,eventId;

async function start(trial){
  const context={...env,PORT:'19012',MORE_PRICE_ORIGIN:origin};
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
  return {status:response.status,data};
}
async function workspace(){
  const response=await fetch(origin+'/events/'+eventId+'/workspace',{headers:{cookie}});
  assert.equal(response.status,200);
  return response.json();
}
function cents(value){
  const match=/^(-?)(\d+)(?:\.(\d{1,2})0*)?$/.exec(String(value));
  assert(match,'Importe en centésimos inválido');
  return BigInt(match[1]+match[2]+(match[3]||'').padEnd(2,'0'));
}
function money(n){return String(n/100n)+'.'+String(n%100n).padStart(2,'0')}
function balance(open,supplierId){
  let due=0n;
  for(const item of open.values())if(item.supplierId===supplierId)due+=item.amount;
  return due;
}
function apply(open,supplierId,purchaseId,amount){
  const debt=open.get(purchaseId);
  assert.equal(debt?.supplierId,supplierId,'Un pago alcanzó una compra equivocada');
  assert(amount>0n&&amount<=debt.amount,'Aplicación fuera de saldo');
  if(amount===debt.amount)open.delete(purchaseId);
  else debt.amount-=amount;
}
// Reconstrucción independiente a partir de las operaciones visibles, en cualquier orden.
function pending(w){
  const open=new Map();
  for(const o of w.operations)if(o.purchase?.payment==='CREDIT'){
    open.set(o.id,{supplierId:o.purchase.supplierId,amount:cents(o.purchase.total)});
  }
  for(const o of w.operations)if(o.type==='SUPPLIER_PAYMENT'){
    const p=o.supplierPayment;
    assert.equal(p.allocations.reduce((sum,line)=>sum+cents(line.amount),0n),cents(p.amount));
    for(const line of p.allocations)apply(open,p.supplierId,line.purchaseId,cents(line.amount));
  }
  return open;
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
  const {suppliers}=initial.drinks;
  const cava=suppliers.find(s=>s.id==='cava');
  const other=suppliers.find(s=>s.id!=='cava');
  const wine=initial.products.find(p=>p.sku==='TB-BGTAN-750');
  const account=initial.accounts.find(c=>c.currency==='UYU');
  const open=pending(initial);
  const posted=new Map();
  const stock=new Map(initial.products.map(p=>[p.id,Number(p.quantity)]));
  let cash=cents(account.balance);
  assert(cash>=101n,'Faltan UYU 1,01 en la caja de prueba');
  async function verify(){
    const w=await workspace();
    assert.equal(w.operations.length,initial.operations.length+posted.size);
    assert.equal(cents(w.accounts.find(a=>a.id===account.id).balance),cash);
    assert.deepEqual(new Map(w.products.map(p=>[p.id,Number(p.quantity)])),stock);
    assert.deepEqual(pending(w),open);
    for(const [id,expected] of posted){
      const o=w.operations.find(o=>o.id===id);
      assert.equal(o.type,expected.type);
      if(o.type==='PURCHASE'){
        assert.equal(o.purchase.payment,'CREDIT');
        assert.equal(o.purchase.dueDate??null,expected.dueDate??null);
        assert.equal(o.stock.length,1);
        assert.equal(o.cash.length,0);
      }else{
        assert.equal(o.stock.length,0);
        assert.equal(o.cash.length,expected.payment==='CASH'?1:0);
        if(o.cash.length)assert.equal(cents(o.cash[0].delta),-cents(expected.amount));
        assert.deepEqual(o.supplierPayment,expected.note);
      }
    }
  }
  const credit=(vendor,product,total,dueDate)=>({supplierId:vendor.supplierId,payment:'CREDIT',dueDate,
    items:[{productId:product.id,quantity:'1',unitCost:money(total)}]});
  async function buy(body,id=key()){
    const {data}=await post(purchases,body,200,id);
    const item=body.items[0];
    assert.equal(data.payment,'CREDIT');
    assert.equal(cents(data.total),cents(item.unitCost));
    assert(data.operationId);
    posted.set(data.operationId,{type:'PURCHASE',dueDate:body.dueDate});
    open.set(data.operationId,{supplierId:body.supplierId,amount:cents(data.total)});
    stock.set(item.productId,stock.get(item.productId)+1);
    return data.operationId;
  }
  function paid(data,body,allocations){
    const {operationId,...note}=data;
    assert(operationId);
    assert.equal(note.supplierId,body.supplierId);
    assert.equal(note.supplierName,suppliers.find(v=>v.supplierId===body.supplierId).name);
    assert.equal(note.payment,body.payment);
    assert.equal(cents(note.amount),cents(body.amount));
    assert.equal(cents(note.balanceBefore),balance(open,body.supplierId));
    assert.deepEqual(note.allocations.map(l=>[l.purchaseId,cents(l.amount)]),allocations);
    for(const [id,amount] of allocations)apply(open,body.supplierId,id,amount);
    assert.equal(cents(note.balanceAfter),balance(open,body.supplierId));
    if(note.payment==='CASH')cash-=cents(note.amount);
    posted.set(operationId,{type:'SUPPLIER_PAYMENT',payment:note.payment,amount:note.amount,note});
  }

  const cost=cash+100n;
  const order=credit(cava,wine,cost);
  const orderKey=key();
  await post(purchases,{...order,dueDate:'2035-02-29'},400);
  await post(purchases,{...order,accountId:account.id},400);
  const purchaseId=await buy(order,orderKey);
  await post(purchases,{...order,dueDate:'2035-12-21'},409,orderKey);
  const partial={supplierId:cava.supplierId,purchaseId,payment:'CASH',accountId:account.id,amount:'1.01'};
  await post(payments,partial,401,key(),{session:null});
  await post(payments,partial,403,key(),{event:randomUUID()});
  await post(payments,partial,400,null);
  await post(payments,{...partial,amount:'0.00'},400);
  await post(payments,{...partial,accountId:undefined},400);
  await post(payments,{...partial,payment:'TRANSFER'},400);
  await post(payments,{...partial,supplierId:other.supplierId},409);
  await post(payments,{...partial,amount:money(cost)},409);
  await verify();

  const partialKey=key();
  const [first,retry]=await Promise.all([post(payments,partial,200,partialKey),post(payments,partial,200,partialKey)]);
  assert.deepEqual(retry.data,first.data);
  paid(first.data,partial,[[purchaseId,101n]]);
  await verify();
  const rest=cost-101n;
  const wire={supplierId:cava.supplierId,purchaseId,payment:'TRANSFER',amount:money(rest)};
  await post(payments,{...wire,amount:money(rest+1n)},409);
  const attempts=[key(),key()];
  const race=await Promise.all(attempts.map(id=>post(payments,wire,[200,409],id)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409],'El remanente solo se puede liquidar una vez');
  const winner=race.findIndex(r=>r.status===200);
  paid(race[winner].data,wire,[[purchaseId,rest]]);
  assert.deepEqual((await post(payments,wire,200,attempts[winner])).data,race[winner].data);
  assert.deepEqual((await post(payments,partial,200,partialKey)).data,first.data);
  await post(payments,{...partial,amount:'1.00'},409,partialKey);
  assert.equal((await post(purchases,order,200,orderKey)).data.operationId,purchaseId);
  await verify();

  // FIFO requiere que el proveedor no tenga compromisos de otras pruebas por delante.
  const vendor=[cava,...suppliers].find(v=>balance(open,v.supplierId)===0n);
  if(vendor){
    const sku=vendor===cava?'TB-BGALB-750':globalThis.TukiBebidas.products.findLast(p=>p.supplierId===vendor.id).sku;
    const bottle=initial.products.find(p=>p.sku===sku);
    const oldest=await buy(credit(vendor,bottle,375n,'2036-05-05'));
    const latest=await buy(credit(vendor,bottle,510n,'2035-01-01'));
    const fifo={supplierId:vendor.supplierId,payment:'TRANSFER',amount:'6.05'};
    const fifoKey=key();
    const {data}=await post(payments,fifo,200,fifoKey);
    paid(data,fifo,[[oldest,375n],[latest,230n]]);
    await verify();
    const last={...fifo,purchaseId:latest,amount:'2.80'};
    paid((await post(payments,last)).data,last,[[latest,280n]]);
    assert.deepEqual((await post(payments,fifo,200,fifoKey)).data,data);
    console.log('OK · FIFO por antigüedad aun con vencimientos invertidos');
  }else console.warn('FIFO sin probar. Todos los proveedores tienen saldos previos y se conservaron.');
  assert.deepEqual(open,pending(initial),'No deben quedar deudas nuevas ni modificarse las anteriores');
  await verify();

  await stop();
  await start(false);
  assert.equal((await workspace()).event.role,'OPERATOR');
  await post(payments,partial,403);
  await verify();
  const {rows:ops}=await db.query(`SELECT id,status FROM more_price.operations
    WHERE event_id=$1 AND idempotency_key LIKE $2`,[eventId,prefix+'%']);
  assert.deepEqual(ops.map(o=>o.id).sort(),[...posted.keys()].sort());
  assert(ops.every(o=>o.status==='CONFIRMED'));
  const {rows:audit}=await db.query(`SELECT entity_id AS id FROM more_price.audit_log
    WHERE event_id=$1 AND actor_user_id=$2 AND entity_id=ANY($3::uuid[])`,[eventId,initial.userId,[...posted.keys()]]);
  assert.deepEqual(audit.map(o=>o.id).sort(),[...posted.keys()].sort(),'Se requiere una auditoría por operación');
  console.log('OK · crédito, pago parcial, transferencias, permisos, reintentos, concurrencia, stock y auditoría. Único egreso de UYU 1,01.');
}finally{
  if(cookie&&server&&!server.killed)await fetch(origin+'/auth/logout',{method:'POST',headers:{origin,cookie}}).catch(()=>{});
  await stop();
  await db.end();
}
