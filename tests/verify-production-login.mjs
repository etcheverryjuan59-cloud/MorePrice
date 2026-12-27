// Ejercita el modo de producción exclusivamente contra PostgreSQL de QA y un servidor local.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';

const env={...process.env};
assert(!env.VERCEL&&!env.VERCEL_ENV&&!env.TUKI_BEVERAGE_PREVIEW);
const url=new URL(env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:55439');
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
delete env.DATABASE_URL_UNPOOLED;
const db=new pg.Client({connectionString:env.DATABASE_URL});
const userId=randomUUID(),eventId=randomUUID();
const alias='admin',email=userId+'@example.invalid';
const origin='http://127.0.0.1:19023';
const secret=()=>randomBytes(32).toString('base64url');
const token=secret(),passwords=[secret(),secret()];
let server,created=false;

async function post(endpoint,body,cookie){
  const response=await fetch(origin+'/auth/'+endpoint,{
    method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000)
  });
  await response.arrayBuffer();
  return response;
}
function denied(response){
  assert(response.status>=400&&response.status<500,'Se esperaba un rechazo, llegó '+response.status);
  assert(!response.headers.has('set-cookie'));
}
const login=password=>post('login',{email:alias,password});
const activate=password=>post('activate',{token,password});
const events=cookie=>fetch(origin+'/events',{headers:{cookie},signal:AbortSignal.timeout(10000)});

try{
  await db.connect();
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:'more_price_test',port:55439});
  await db.query('BEGIN');
  try{
    await db.query("INSERT INTO more_price.users(id,email,display_name) VALUES ($1,$2,'QA activación')",[userId,email]);
    await db.query('INSERT INTO more_price.platform_admins(user_id) VALUES ($1)',[userId]);
    await db.query(`INSERT INTO more_price.events(id,code,name,status,starts_at,created_by)
      VALUES ($1,$2,'QA acceso','ACTIVE',now(),$3)`,[eventId,'QA-'+eventId.slice(0,18),userId]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')",[eventId,userId]);
    await db.query('COMMIT');
    created=true;
  }catch(error){await db.query('ROLLBACK');throw error;}
  server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{
    env:{...env,PORT:'19023',MORE_PRICE_ORIGIN:origin,VERCEL_ENV:'production',
      TUKI_ADMIN_ID:userId,TUKI_SHIFT_EVENT:eventId,TUKI_PREVIEW_TRIAL_EVENT:eventId,
      TUKI_SETUP_DIGEST:createHash('sha256').update(token).digest('hex')},
    stdio:['ignore','pipe','inherit'],windowsHide:true
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor local no disponible')})]);
  denied(await post('preview-trial',{}));
  denied(await login(alias));
  denied(await post('activate',{token:secret(),password:secret()}));
  denied(await activate(alias));
  const mobile=process.argv.includes('--mobile');
  const attempts=mobile?[]:await Promise.all(passwords.map(activate));
  if(mobile){
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({channel:'msedge',args:['--disable-gpu']});
    try{
      const page=await browser.newPage({viewport:{width:360,height:790},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(45000);
      await page.goto(origin+'/app#activar='+token);
      await page.locator('#login [name=confirm]').waitFor();
      assert(!page.url().includes(token),'Se debe quitar el código de la URL');
      assert.equal(await page.inputValue('#login [name=email]'),alias);
      await page.fill('#login [name=password]',passwords[0]);
      await page.fill('#login [name=confirm]',passwords[1]);
      await page.tap('#login [type=submit]');
      assert.match(await page.innerText('#notice'),/no coinciden/);
      await page.fill('#login [name=confirm]',passwords[0]);
      const [result]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/auth/activate')),page.tap('#login [type=submit]')]);
      assert.equal(result.status(),200);
      assert(!result.headers()['set-cookie']);
      await page.locator('.event-card').first().waitFor();
      console.log('OK · activación móvil e ingreso automático');
    }catch(error){throw Error(String(error).replaceAll(token,'[privado]').slice(0,320));}
    finally{await browser.close();}
    denied(await activate(passwords[1]));
  }
  const winner=mobile?0:attempts.findIndex(r=>r.status===200);
  if(!mobile){
    assert(winner!==-1,'No se activó la cuenta. Estados: '+attempts.map(r=>r.status).join(', '));
    assert(!attempts[winner].headers.has('set-cookie'));
    denied(attempts[1-winner]);
  }
  denied(await activate(secret()));
  denied(await login(alias));
  denied(await login(passwords[1-winner]));
  const ok=await login(passwords[winner]);
  assert.equal(ok.status,200);
  const cookie=ok.headers.get('set-cookie')?.split(';')[0];
  assert(cookie,'Falta la sesión del administrador');
  const authorized=await events(cookie);
  assert.equal(authorized.status,200);
  const {events:list}=await authorized.json();
  assert.deepEqual(list.map(e=>[e.id,e.role]),[[eventId,'ADMIN']]);
  assert.equal((await post('logout',{},cookie)).status,204);
  assert.equal((await events(cookie)).status,401);
  console.log('OK · activación de uso único, clave personal, alias, rol y cierre de sesión',mobile?'móvil':'concurrente');
}finally{
  try{
    if(server&&server.exitCode===null&&server.signalCode===null){
      const stopped=once(server,'exit');server.kill();await stopped;
    }
    if(created){
      // Conservar la auditoría y deshabilitar solo la cuenta de esta ejecución.
      await db.query("UPDATE more_price.users SET status='DISABLED' WHERE id=$1",[userId]);
      await db.query('DELETE FROM more_price.platform_admins WHERE user_id=$1',[userId]);
      await db.query("UPDATE more_price.events SET status='CLOSED' WHERE id=$1 AND created_by=$2",[eventId,userId]);
    }
  }finally{await db.end();}
}
