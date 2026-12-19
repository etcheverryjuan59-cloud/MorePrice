// Solo para el clúster local de pruebas. No intervenir turnos abiertos por otro proceso.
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
delete env.TUKI_SHIFT_EVENT;
const db=new pg.Client({connectionString:env.DATABASE_URL});
const prefix='prueba-turnos-'+randomUUID()+'-';
const key=()=>prefix+randomUUID();
const origin='http://127.0.0.1:19014';
const shifts='/cash-shifts',sales='/sales/cash',purchases='/purchases',payments='/supplier-payments';
let server,cookie,eventId,trial=false;

async function start(enableTrial){
  trial=enableTrial;
  const context={...env,PORT:'19014',MORE_PRICE_ORIGIN:origin,TUKI_SHIFT_EVENT:eventId};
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
function bills(value){
  const counts={};
  let remaining=Number(value/scale);
  for(const denomination of [2000,1000,500,200,100,50,20,10,5,2,1]){
    const count=Math.floor(remaining/denomination);
    if(count)counts[denomination]=count;
    remaining%=denomination;
  }
  return counts;
}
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
  const wine=initial.products.find(p=>p.sku==='TB-BGROS-750');
  const supplierId=initial.drinks.suppliers.find(s=>s.id==='cava').supplierId;
  const price=units(wine.price);
  assert(price>0n&&price%100n===0n);
  const cost=money(price).slice(0,-2);
  const posted=new Map();
  const baseline=units(account.balance);
  let balance=baseline,version=BigInt(account.version),stock=Number(wine.quantity),shiftId;
  let previousCloseId=initial.operations.find(o=>o.type==='CASH_CLOSE'&&o.shift?.accountId===accountId)?.id??null;
  function command(action,amount=balance,reason){
    return {action,accountId,version:String(version),amount:money(amount),reason,
      ...(action==='OPEN'?{previousCloseId}:{shiftId})};
  }
  function record(data,type,delta,quantity=0){
    const id=data.operationId;
    assert(id&&!posted.has(id));
    const before=balance;
    balance+=delta;
    if(delta)version++;
    stock+=quantity;
    posted.set(id,{type,before,delta,quantity,version,data});
  }
  function shift(body,data){
    const {action}=body;
    const amount=units(body.amount);
    const delta=action==='IN'?amount:action==='OUT'?-amount:amount-balance;
    assert.equal(data.accountId,accountId);
    assert.equal(units(data.amount),amount);
    assert.equal(units(data.before),balance);
    assert.equal(units(data.difference),['OPEN','CLOSE'].includes(action)?delta:0n);
    assert.equal(BigInt(data.versionBefore),version);
    if(body.reason)assert.equal(data.reason,body.reason);
    if(action==='OPEN')shiftId=data.operationId;
    assert.equal(data.shiftId,shiftId);
    record(data,'CASH_'+action,delta);
    assert.equal(units(data.after),balance);
    assert.equal(BigInt(data.versionAfter),version);
    if(action==='CLOSE'){previousCloseId=data.operationId;shiftId=undefined}
  }
  async function confirm(body){
    const {data}=await post(shifts,body);
    shift(body,data);
  }
  async function verify(){
    const w=await workspace();
    const active=w.accounts.find(a=>a.id===accountId);
    assert.equal(units(active.balance),balance);
    assert.equal(BigInt(active.version),version);
    assert.equal(Number(w.products.find(p=>p.id===wine.id).quantity),stock);
    assert.equal(w.operations.length,initial.operations.length+posted.size);
    assert.deepEqual((await openRows()).map(r=>r.id),shiftId?[shiftId]:[]);
    for(const [id,entry] of posted){
      const o=w.operations.find(o=>o.id===id);
      assert.equal(o?.type,entry.type);
      assert.equal(o.stock.length,entry.quantity?1:0);
      if(entry.quantity)assert.equal(Number(o.stock[0].delta),entry.quantity);
      assert.equal(o.cash.length,entry.delta?1:0);
      if(entry.delta){
        const [m]=o.cash;
        assert.equal(m.id,accountId);
        assert.equal(units(m.delta),entry.delta);
        assert.equal(units(m.before),entry.before);
        assert.equal(units(m.after),entry.before+entry.delta);
        assert.equal(BigInt(m.sequence),entry.version);
      }
      if(o.type.startsWith('CASH_')){
        for(const field of ['accountId','shiftId','before','after','amount','difference','versionBefore','versionAfter','reason']){
          assert.equal(o.shift[field],entry.data[field],o.type+' '+field);
        }
      }
    }
  }

  // Un ciclo sin diferencia no incrementa la versión. El cierre previo evita reaperturas tardías.
  const first=command('OPEN');
  await post(shifts,first,401,key(),{session:null});
  await post(shifts,first,403,key(),{event:randomUUID()});
  await post(shifts,first,400,null);
  await post(shifts,{...first,version:String(version+1n)},409);
  await post(shifts,command('OPEN',balance+1n),400);
  await confirm(first);
  await confirm(command('CLOSE'));
  await post(shifts,first,409);
  await verify();

  const open=command('OPEN');
  const attempts=[key(),key()];
  const opens=await race(...attempts.map(id=>post(shifts,open,[200,409],id)));
  const winner=opens.findIndex(r=>r.status===200);
  shift(open,opens[winner].data);
  const firstShift=shiftId;
  await post(shifts,open,409);
  await post(shifts,command('IN',100n),400);
  await post(shifts,command('OUT',100n),400);
  await post(shifts,command('OUT',balance+1n,'Sin fondos'),409);
  const fund=2n*price+1234n;
  const deposit=command('IN',fund,'Fondo para compras de prueba');
  await post(shifts,{...deposit,shiftId:undefined},400);
  await post(shifts,{...deposit,amount:'0.00001'},400);
  await post(shifts,{...deposit,amount:'0'},400);
  const depositKey=key();
  const deposits=await Promise.all([post(shifts,deposit,200,depositKey),post(shifts,deposit,200,depositKey)]);
  assert.deepEqual(deposits[0].data,deposits[1].data);
  shift(deposit,deposits[0].data);
  await post(shifts,deposit,409);
  await post(shifts,{...deposit,reason:'Otro concepto'},409,depositKey);
  await verify();

  const items=[{productId:wine.id,quantity:'1',unitCost:cost}];
  const credit=(await post(purchases,{supplierId,payment:'CREDIT',items})).data;
  record(credit,'PURCHASE',0n,1);
  const order={supplierId,items,accountId,payment:'CASH',shiftId};
  const payment={supplierId,purchaseId:credit.operationId,accountId,payment:'CASH',amount:cost,shiftId};
  const sale={accountId,currency:'UYU',amount:money(price),items:[{productId:wine.id,quantity:'1'}],shiftId};
  const replays=[];
  for(const [path,body,type,delta,quantity] of [
    [purchases,order,'PURCHASE',-price,1],[payments,payment,'SUPPLIER_PAYMENT',-price,0],[sales,sale,'SALE',price,-1]
  ]){
    await post(path,{...body,shiftId:undefined},409);
    await post(path,{...body,shiftId:randomUUID()},409);
    const id=key(),{data}=await post(path,body,200,id);
    record(data,type,delta,quantity);
    replays.push({path,body,id,data});
  }
  await verify();

  const counted=(balance/scale+1n)*scale;
  const close={...command('CLOSE',counted,'Sobrante del arqueo'),denominations:bills(counted)};
  await post(shifts,{...close,reason:undefined},400);
  await post(shifts,{...close,version:String(version-1n)},409);
  await post(shifts,{...close,denominations:{'1':1}},400);
  const closes=await race(post(shifts,close,[200,409]),post(shifts,close,[200,409]));
  const closed=closes.find(r=>r.status===200).data;
  shift(close,closed);
  const history=await workspace();
  assert.deepEqual(history.operations.find(o=>o.id===closed.operationId).shift.denominations,close.denominations);
  for(const {path,body,id,data} of replays)assert.deepEqual((await post(path,body,200,id)).data,data);
  assert.deepEqual((await post(shifts,open,200,attempts[winner])).data,opens[winner].data);
  await post(sales,sale,409);
  await post(purchases,order,409);
  await verify();

  // Si la venta gana cambia la versión. Si gana el cierre ya no se puede cobrar con ese turno.
  await confirm(command('OPEN',balance+1n,'Ajuste positivo de apertura'));
  await post(shifts,{...command('IN',100n,'Intento anterior'),shiftId:firstShift},409);
  await post(sales,sale,409);
  const raceClose=command('CLOSE');
  const [sold,ended]=await race(post(sales,{...sale,shiftId},[200,409]),post(shifts,raceClose,[200,409]));
  if(sold.status===200){
    record(sold.data,'SALE',price,-1);
    await confirm(command('CLOSE'));
  }else shift(raceClose,ended.data);
  await verify();

  // Completar la segunda venta si el cierre ganó y recuperar el saldo y stock iniciales.
  await confirm(command('OPEN',balance-1n,'Ajuste negativo de apertura'));
  if(sold.status!==200)record((await post(sales,{...sale,shiftId})).data,'SALE',price,-1);
  await confirm(command('OUT',fund,'Retiro del fondo de prueba'));
  assert(balance>baseline);
  const last=command('CLOSE',baseline,'Faltante del arqueo'),lastKey=key();
  const {data}=await post(shifts,last,200,lastKey);
  shift(last,data);
  assert.deepEqual((await post(shifts,last,200,lastKey)).data,data);
  assert.equal(balance,baseline);
  assert.equal(stock,Number(wine.quantity));
  await verify();
  const shiftIds=[...posted].filter(([,o])=>o.type.startsWith('CASH_')).map(([id])=>id);
  const {rows:audit}=await db.query(`SELECT entity_id AS id FROM more_price.audit_log
    WHERE event_id=$1 AND actor_user_id=$2 AND entity_id=ANY($3::uuid[])`,[eventId,initial.userId,shiftIds]);
  assert.deepEqual(audit.map(o=>o.id).sort(),shiftIds.sort(),'Una auditoría por apertura, cierre, ingreso y egreso');
  await stop();
  await start(false);
  await post(shifts,command('OPEN'),403);
  assert.equal((await openRows()).length,0);
  console.log('OK · turnos, arqueo, permisos, reintentos, venta contra cierre, compras y pagos. Saldo y stock restituidos.');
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
