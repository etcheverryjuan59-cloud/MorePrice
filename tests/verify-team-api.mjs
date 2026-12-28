// Servidor local con permisos de producción. Solo contra el clúster de QA y sin turnos ajenos.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import pg from 'pg';

const env={...process.env};
assert(!env.VERCEL&&!env.VERCEL_ENV&&!env.TUKI_BEVERAGE_PREVIEW);
assert.equal(env.PGHOST,'127.0.0.1');
assert.equal(env.PGPORT,'55439');
assert.equal(env.PGDATABASE,'more_price_test');
const url=new URL(env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:55439');
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
for(const name of ['DATABASE_URL_UNPOOLED','TUKI_RUNTIME_DATABASE_URL','TUKI_SHIFT_EVENT',
  'TUKI_PREVIEW_TRIAL_EVENT','MORE_PRICE_HTTP_DATABASE_URL'])delete env[name];
const db=new pg.Client({connectionString:env.DATABASE_URL});
const origin='http://127.0.0.1:19024';
const secret=()=>randomBytes(32).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');
const owner=randomUUID(),setup=secret(),prefix='equipo-'+owner+'-';
const emails=['admin','uno','dos','legacy'].map(k=>prefix+k+'@example.invalid');
const sessions=new Map();
// --restricted prueba los GRANT reales con un rol efímero sin LOGIN, en este clúster local.
const localRole='qa_tuki_'+randomBytes(12).toString('hex');
let grants;
async function restrict(){
  const sql=(await readFile(new URL('../backend/production-grants.sql',import.meta.url),'utf8')).replaceAll('tuki_web',localRole);
  await db.query('BEGIN');
  try{
    await db.query('CREATE ROLE '+localRole+' NOLOGIN');
    await db.query(sql);
    await db.query('COMMIT');
    grants=sql;
  }catch(error){await db.query('ROLLBACK');throw error;}
  const appUrl=new URL(env.DATABASE_URL);
  appUrl.searchParams.set('options','-c role='+localRole);
  const app=new pg.Client({connectionString:appUrl.href});
  await app.connect();
  try{
    const {rows:[r]}=await app.query("SELECT current_user,has_table_privilege(current_user,'more_price.users','DELETE') AS unsafe");
    assert.equal(r.current_user,localRole);
    assert(!r.unsafe);
  }finally{await app.end();}
  env.DATABASE_URL=appUrl.href;
}
let server,eventId,team,base,admin,accountId,created=false;

async function call(path,cookie,body,{reject=false,race=false,method=body?'POST':'GET',site=origin,key=prefix+randomUUID()}={}){
  const headers={origin:site,'content-type':'application/json','idempotency-key':key};
  if(cookie)headers.cookie=cookie;
  const response=await fetch(origin+path,{method,headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const data=response.status===204?{}:await response.json();
  const message=method+' '+path+' '+(body?.action||'')+' devolvió '+response.status;
  if(reject||(race&&!response.ok)){
    assert(response.status>=400&&response.status<500&&response.status!==429,message);
    assert(!response.headers.has('set-cookie'));
  }else assert(response.ok,message);
  return {ok:response.ok,status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const deny=(path,session,body,options)=>call(path,session,body,{...options,reject:true});
const send=async(path,session,body)=>(await call(path,session,body)).data;
const workspace=session=>send(base+'/workspace',session);
const update=(action,userId,role)=>send(team,admin,{action,userId,role});
const activate='/auth/team-activate';
async function login(userId,email,password){
  const {cookie,data}=await call('/auth/login',null,{email,password});
  assert(cookie&&data.userId===userId,'La sesión debe pertenecer al usuario que se autenticó');
  sessions.set(userId,cookie);
  return cookie;
}
async function openRows(){
  return (await db.query(`SELECT o.id,o.user_id,o.idempotency_key AS key FROM more_price.operations o
    JOIN more_price.events e ON e.id=o.event_id
    WHERE e.code='TUKI-BEBIDAS-V1' AND o.type='CASH_OPEN' AND o.status='CONFIRMED'
      AND NOT EXISTS (SELECT 1 FROM more_price.operations c WHERE c.event_id=o.event_id
        AND c.type='CASH_CLOSE' AND c.status='CONFIRMED'
        AND CASE WHEN c.notes IS JSON OBJECT THEN c.notes::jsonb->>'shiftId' END=o.id::text)`)).rows;
}
async function turn(action,shiftId){
  const w=await workspace(admin);
  const {balance,version}=w.accounts.find(a=>a.id===accountId);
  return {action,accountId,version:String(version),amount:balance,...(action==='OPEN'?
    {previousCloseId:w.operations.find(o=>o.type==='CASH_CLOSE'&&o.shift?.accountId===accountId)?.id??null}:{shiftId})};
}
const till=w=>w.accounts.find(a=>a.id===accountId);
async function cashierTurn(session,action,shiftId){
  // El titular aporta el importe de prueba para dejar el saldo intacto. La
  // aplicación del cajero nunca conoce el saldo anterior a su apertura.
  const {balance}=till(await workspace(admin));
  const {revision}=till(await workspace(session));
  return {action,accountId,revision,amount:balance,...(action==='OPEN'?{reason:'Fondo inicial contado'}:{shiftId})};
}
async function privateView(session,role){
  const w=await workspace(session);
  assert.equal(w.event.role,role);
  assert.equal(w.identity.platformAdmin,false);
  assert(!w.members?.length&&!w.teamAudit?.length,'Solo el titular puede ver el directorio y sus cambios');
  await deny(team,session,{action:'invite',name:'Otra persona',email:emails[3],role:'ADMIN'});
  await deny(team,session,{action:'role',userId:w.userId,role:role==='ADMIN'?'VIEWER':'ADMIN'});
}

try{
  await db.connect();
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:'more_price_test',port:55439});
  assert.equal((await openRows()).length,0,'Turno local abierto. Se detuvo la prueba sin modificarlo.');
  ({eventId}=JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{env,encoding:'utf8',windowsHide:true})));
  base='/events/'+eventId;
  team='/admin'+base+'/team';
  await db.query('BEGIN');
  try{
    await db.query("INSERT INTO more_price.users(id,email,display_name) VALUES ($1,$2,'QA equipo')",[owner,emails[0]]);
    await db.query('INSERT INTO more_price.platform_admins(user_id) VALUES ($1)',[owner]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')",[eventId,owner]);
    await db.query('COMMIT');
    created=true;
  }catch(error){await db.query('ROLLBACK');throw error;}
  if(process.argv.includes('--restricted'))await restrict();
  server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{
    env:{...env,PORT:'19024',MORE_PRICE_ORIGIN:origin,VERCEL_ENV:'production',
      TUKI_ADMIN_ID:owner,TUKI_SHIFT_EVENT:eventId,TUKI_SETUP_DIGEST:digest(setup)},
    stdio:['ignore','pipe','inherit'],windowsHide:true
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor local no disponible')})]);
  const ownerPassword=secret();
  await send('/auth/activate',null,{token:setup,password:ownerPassword});
  admin=await login(owner,'admin',ownerPassword);
  const invite=email=>({action:'invite',name:'Caja de prueba',email,role:'OPERATOR'});
  await deny(team,null,invite(emails[1]));
  await deny(team,admin,invite(emails[1]),{site:'https://example.invalid'});
  await deny('/admin/events/'+randomUUID()+'/team',admin,invite(emails[1]));
  await deny(team,admin,{...invite(emails[1]),role:'SUPERUSER'});
  await deny(team,admin,{action:'role',userId:owner.toUpperCase(),role:'VIEWER'});
  await deny(team,admin,{action:'suspend',userId:owner});
  await deny('/admin/users',admin,{email:emails[3],displayName:'Cuenta anterior',password:secret()});

  const first=await send(team,admin,invite(emails[1]));
  await deny(team,admin,invite(emails[1].toUpperCase()));
  const renewed=await update('renew',first.userId);
  assert(first.token!==renewed.token&&Date.parse(renewed.expiresAt)>Date.now());
  const a=first.userId,passwordA=secret();
  await deny(activate,null,{token:first.token,password:passwordA});
  await deny(activate,null,{token:renewed.token,password:'corta'});
  await deny(activate,null,{token:renewed.token,password:passwordA},{site:'https://example.invalid'});
  const activation={token:renewed.token,password:passwordA};
  const attempts=await Promise.all([0,1].map(()=>call(activate,null,activation,{race:true})));
  assert.equal(attempts.filter(r=>r.ok).length,1,'Solo una solicitud puede consumir el enlace');
  assert.equal(attempts.find(r=>r.ok).data.email,emails[1]);
  await deny(activate,null,activation);
  await deny(team,admin,{action:'renew',userId:a});
  await deny('/admin'+base+'/access',admin,{email:emails[1],role:'ADMIN'},{method:'PUT'});
  await deny('/admin'+base+'/users/'+a,admin,{role:'ADMIN'},{method:'PUT'});
  const sessionA=await login(a,emails[1],passwordA);
  const second=await send(team,admin,invite(emails[2]));
  const b=second.userId,passwordB=secret();
  assert(a&&b&&a!==b);
  await update('suspend',b);
  await update('restore',b);
  await deny(activate,null,{token:second.token,password:passwordB});
  const replacement=await update('renew',b);
  assert.equal((await send(activate,null,{token:replacement.token,password:passwordB})).email,emails[2]);
  const sessionB=await login(b,emails[2],passwordB);
  await deny('/auth/login',null,{email:emails[1],password:passwordB});
  await privateView(sessionA,'OPERATOR');
  await privateView(sessionB,'OPERATOR');
  await deny('/events/'+randomUUID()+'/workspace',sessionA);
  const initial=await workspace(admin);
  for(const email of emails.slice(1,3))assert(initial.members.some(m=>m.email===email&&m.role==='OPERATOR'));
  const visible=JSON.stringify(initial);
  for(const {token} of [first,renewed,second,replacement]){
    assert(!visible.includes(token)&&!visible.includes(digest(token)),'El panel contiene secretos de invitación');
  }
  const account=initial.accounts.find(x=>x.currency==='UYU');
  accountId=account.id;
  const product=initial.products.find(p=>p.sku==='TB-CCO-600');
  const productId=product.id;
  assert(Number(product.quantity)>=2);
  const shifts=base+'/cash-shifts',sales=base+'/sales/cash';
  const purchase={payment:'CREDIT',supplierId:initial.drinks.suppliers[0].supplierId,
    items:[{productId,quantity:'1',unitCost:'1.00'}]};
  const sale=shiftId=>({accountId,currency:'UYU',amount:product.price,shiftId,items:[{productId,quantity:'1'}]});
  const refund=shiftId=>({kind:'RETURN',shiftId,accountId,previousCount:0,amount:product.price,
    reason:'Restitución de la prueba local',items:[{productId,quantity:'1',restock:true}]});
  const posted=new Map(),routes=[];
  const tickets=new Map();
  async function checkCashier(id,other,{busy=false,shiftId=null,closed=false,sequence=0}={}){
    // Intentar cambiar el actor desde la URL no debe alterar la autorización.
    const w=await send(base+'/workspace?userId='+other+'&role=ADMIN&vista=resumen',sessions.get(id));
    assert.equal(w.cashier,true);
    assert.equal(w.userId,id);
    assert(!w.summary&&!w.members?.length&&!w.teamAudit?.length);
    assert(!w.drinks.customers.length&&!w.drinks.suppliers.length);
    assert(w.products.some(p=>p.id===productId&&p.price===product.price));
    assert(w.products.every(p=>!('soldQuantity' in p)&&!('lastCost' in p)));
    const json=JSON.stringify(w);
    for(const foreign of [owner,other,...emails,...initial.drinks.suppliers.map(s=>s.supplierId),
      ...[...posted].filter(([,author])=>author!==id).map(([op])=>op),tickets.get(other)]){
      if(foreign)assert(!json.includes(foreign),'Se comunicó un identificador o contacto ajeno');
    }
    for(const op of w.operations){
      assert.equal(op.operatorId,id);
      assert(!op.stock?.length&&!op.refund&&!op.purchase&&!op.supplierPayment);
      assert(['SALE','CASH_OPEN','CASH_CLOSE'].includes(op.type));
    }
    const ownTicket=tickets.get(id);
    assert.deepEqual(w.operations.filter(o=>o.saleId).map(o=>o.saleId),ownTicket?[ownTicket]:[]);
    const ownShifts=w.operations.filter(o=>o.shift);
    assert.equal(ownShifts.length,shiftId?(closed?2:1):0);
    assert(ownShifts.every(o=>o.shift.shiftId===shiftId));
    const state=till(w);
    if(busy)assert.deepEqual(Object.keys(state).sort(),['busy','currency','id','name']);
    else assert.match(state.revision,/^[\w-]{43}$/);
    assert.equal(Boolean(state.busy),busy);
    assert(!('previousCloseId' in state));
    if(shiftId){
      const opening=ownShifts.find(o=>o.type==='CASH_OPEN');
      assert.equal(opening.id,shiftId);
      assert.equal(String(opening.shift.versionAfter),'0');
      assert(!('before' in opening.shift)&&!('difference' in opening.shift)&&!opening.cash.length);
    }
    if(shiftId&&!closed){
      assert.equal(state.balance,till(await workspace(admin)).balance);
      assert.equal(String(state.version),String(sequence));
    }else assert(!('balance' in state)&&!('version' in state));
    return state;
  }
  async function record(userId,path,body,key){
    const data=(await call(path,sessions.get(userId),body,{key})).data;
    assert(data.operationId&&!posted.has(data.operationId));
    posted.set(data.operationId,userId);
    if(path===shifts&&userId!==owner){
      assert.deepEqual(Object.keys(data).sort(),['after','operationId','shiftId']);
      assert.equal(data.after,body.amount);
      assert.deepEqual((await call(path,sessions.get(userId),body,{key})).data,data);
    }
    return data;
  }
  const ledger=base+'/ledger?productId='+productId+'&accountId='+accountId;
  for(const session of [sessionA,sessionB]){
    for(const route of [base+'/catalog',ledger])assert.equal((await deny(route,session)).status,403);
  }
  for(const route of [base+'/catalog',ledger])await send(route,admin);
  // Sin movimientos entre apertura y cierre, la versión contable se mantiene.
  // La frontera nueva igual debe impedir una apertura con una revisión antigua.
  const staleOpen=await cashierTurn(sessionA,'OPEN');
  const empty=await record(owner,shifts,await turn('OPEN'));
  await record(owner,shifts,await turn('CLOSE',empty.shiftId));
  await deny(shifts,sessionA,staleOpen);
  // Dos personas homónimas usan la misma caja en turnos consecutivos.
  for(const [actor,other] of [[a,b],[b,a]]){
    const mine=sessions.get(actor),theirs=sessions.get(other);
    await checkCashier(actor,other);
    const opening=await cashierTurn(mine,'OPEN');
    await deny(shifts,mine,{...opening,reason:''});
    await deny(shifts,mine,{...await turn('OPEN'),reason:'Fondo inicial contado'});
    await deny(shifts,theirs,opening);
    const openKey=prefix+randomUUID();
    const opened=await record(actor,shifts,opening,openKey);
    const {shiftId}=opened;
    await checkCashier(actor,other,{shiftId});
    await checkCashier(other,actor,{busy:true});
    const staleClose=await cashierTurn(mine,'CLOSE',shiftId);
    await deny(team,admin,{action:'role',userId:actor,role:'VIEWER'});
    await deny(team,admin,{action:'suspend',userId:actor});
    await deny(shifts,theirs,await cashierTurn(theirs,'OPEN'));
    await deny(shifts,theirs,await cashierTurn(theirs,'CLOSE',shiftId));
    await deny(sales,theirs,sale(shiftId));
    for(const action of ['IN','OUT'])await deny(shifts,mine,{...await turn(action,shiftId),amount:'1.0000',reason:'Manual'});
    await deny(base+'/purchases',mine,purchase);
    // El identificador que manda el cliente jamás reemplaza a la sesión.
    const sold=await record(actor,sales,{...sale(shiftId),userId:other,operatorId:owner});
    tickets.set(actor,sold.saleId);
    await checkCashier(actor,other,{shiftId,sequence:1});
    await checkCashier(other,actor,{busy:true});
    await deny(shifts,mine,staleClose);
    const route=base+'/sales/'+sold.saleId+'/refunds';
    routes.push(route);
    await deny(route,mine,refund(shiftId));
    const {rows}=await db.query(`SELECT s.user_id AS seller, i.user_id AS stock, f.user_id AS cash
      FROM more_price.sales s JOIN more_price.inventory_movements i USING(operation_id)
      JOIN more_price.financial_movements f USING(operation_id) WHERE s.operation_id=$1`,[sold.operationId]);
    assert.deepEqual(rows,[{seller:actor,stock:actor,cash:actor}]);
    await record(actor,shifts,await cashierTurn(mine,'CLOSE',shiftId),prefix+randomUUID());
    await checkCashier(actor,other,{shiftId,closed:true});
    await checkCashier(other,actor);
    assert.deepEqual((await call(shifts,mine,opening,{key:openKey})).data,opened);
  }
  const {shiftId}=await record(owner,shifts,await turn('OPEN'));
  for(const path of routes)await record(owner,path,refund(shiftId));
  await record(owner,shifts,await turn('CLOSE',shiftId));
  await checkCashier(a,b);
  await checkCashier(b,a);

  await update('role',a,'VIEWER');
  await deny(base+'/workspace',sessionA);
  const reader=await login(a,emails[1],passwordA);
  await privateView(reader,'VIEWER');
  assert((await send(base+'/catalog',reader)).summary);
  await send(ledger,reader);
  await deny(shifts,reader,await turn('OPEN'));
  await deny(sales,reader,sale(shiftId));
  await deny(base+'/purchases',reader,purchase);
  await update('role',b,'ADMIN');
  await deny(base+'/workspace',sessionB);
  const manager=await login(b,emails[2],passwordB);
  await privateView(manager,'ADMIN');
  assert.equal((await workspace(manager)).operations.length,initial.operations.length+posted.size);
  await update('suspend',b);
  await deny(base+'/workspace',manager);
  await deny('/auth/login',null,{email:emails[2],password:passwordB});
  await update('restore',b);
  await deny(base+'/workspace',manager);
  await privateView(await login(b,emails[2],passwordB),'ADMIN');

  const final=await workspace(admin);
  assert.equal(final.operations.length,initial.operations.length+posted.size);
  assert.equal(final.accounts.find(x=>x.id===accountId).balance,account.balance);
  assert.equal(final.products.find(p=>p.id===productId).quantity,product.quantity);
  for(const [id,actor] of posted)assert.equal(final.operations.find(o=>o.id===id)?.operatorId,actor);
  assert.equal((await openRows()).length,0);
  for(const userId of [a,b]){
    const actions=['STAFF_INVITED','STAFF_RENEWED','STAFF_ACTIVATED','STAFF_ROLE'];
    if(userId===b)actions.push('STAFF_SUSPENDED','STAFF_RESTORED');
    for(const action of actions){
      const actorId=action==='STAFF_ACTIVATED'?userId:owner;
      assert(final.teamAudit.some(x=>x.userId===userId&&x.action===action&&x.actorId===actorId),action);
    }
  }
  console.log('OK · dos cajeros aislados, consultas e informes protegidos, turnos, reintentos, responsables y sesiones revocadas. Saldo y stock restituidos.');
}finally{
  try{
    if(admin&&server&&!server.killed){
      for(const row of (await openRows()).filter(r=>r.key.startsWith(prefix))){
        const session=sessions.get(row.user_id);
        await send(base+'/cash-shifts',session,row.user_id===owner?
          await turn('CLOSE',row.id):await cashierTurn(session,'CLOSE',row.id));
      }
    }
  }finally{
    try{
      if(server&&server.exitCode===null&&server.signalCode===null){
        const stopped=once(server,'exit');server.kill();await stopped;
      }
      if(created){
        // Deshabilitar únicamente las cuentas ficticias de esta ejecución. Conservar el historial.
        await db.query("UPDATE more_price.users SET status='DISABLED' WHERE email=ANY($1::text[])",[emails]);
        await db.query('DELETE FROM more_price.platform_admins WHERE user_id=$1',[owner]);
      }
    }finally{
      try{
        if(grants){
          await db.query('BEGIN');
          await db.query(grants.replaceAll('GRANT ','REVOKE ').replaceAll(' TO '+localRole,' FROM '+localRole));
          await db.query('DROP ROLE '+localRole);
          await db.query('COMMIT');
        }
      }finally{await db.end();}
    }
  }
}
