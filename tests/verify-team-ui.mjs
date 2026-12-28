// Prueba de uso en dos contextos móviles. Solo se admiten el servidor y la base locales de QA.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';
import {chromium} from 'playwright-core';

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
const origin='http://127.0.0.1:19025';
const db=new pg.Client({connectionString:env.DATABASE_URL});
const owner=randomUUID(),email=owner+'@example.invalid',staffEmail='caja-'+email;
const secret=()=>randomBytes(32).toString('base64url');
const setup=secret(),ownerPassword=secret(),staffPassword=secret();
let browser,server,created=false,step='preparar QA',pageErrors=0;

const fit=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
  [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)),
  'La vista vertical requiere desplazamiento horizontal');
async function mobile(){
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  context.setDefaultTimeout(30000);
  context.on('page',page=>page.on('pageerror',()=>{pageErrors++;}));
  return context.newPage();
}
async function submit(page,selector,path){
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),
    page.tap(selector+' [type=submit]')
  ]);
  assert(response.ok(),'El servidor devolvió '+response.status());
  return response;
}
const status=page=>page.evaluate(async()=> (await fetch('/events')).status);
async function loginInOtherTab(tab,email,password){
  const result=await tab.evaluate(async data=>{
    const response=await fetch('/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return response.status;
  },{email,password});
  assert.equal(result,200);
}

try{
  await db.connect();
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:'more_price_test',port:55439});
  const {eventId}=JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types','backend/seed-tuki-drinks.mjs','--apply'],{env,encoding:'utf8',windowsHide:true}));
  const team='/admin/events/'+eventId+'/team';
  const view=name=>origin+'/app?evento='+eventId+'&vista='+name;
  await db.query('BEGIN');
  try{
    await db.query("INSERT INTO more_price.users(id,email,display_name) VALUES ($1,$2,'QA móvil')",[owner,email]);
    await db.query('INSERT INTO more_price.platform_admins(user_id) VALUES ($1)',[owner]);
    await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES ($1,$2,'ADMIN')",[eventId,owner]);
    await db.query('COMMIT');
    created=true;
  }catch(error){await db.query('ROLLBACK');throw error;}
  server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{
    env:{...env,PORT:'19025',MORE_PRICE_ORIGIN:origin,VERCEL_ENV:'production',TUKI_ADMIN_ID:owner,
      TUKI_SHIFT_EVENT:eventId,TUKI_SETUP_DIGEST:createHash('sha256').update(setup).digest('hex')},
    stdio:['ignore','pipe','inherit'],windowsHide:true
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Servidor no disponible')})]);
  step='abrir la cuenta administradora';
  browser=await chromium.launch({channel:'msedge',args:['--disable-gpu'],timeout:90000});
  const admin=await mobile();
  const ready=await admin.request.post(origin+'/auth/activate',{headers:{origin},data:{token:setup,password:ownerPassword}});
  assert(ready.ok());
  await admin.goto(view('usuarios'));
  await admin.fill('#login [name=email]','admin');
  await admin.fill('#login [name=password]',ownerPassword);
  await submit(admin,'#login','/auth/login');
  const invite='[data-team="invite"]',form='#detail form#team-action';
  step='abrir Usuarios en vertical';
  await admin.locator(invite).waitFor();
  await fit(admin);
  step='completar la invitación';
  await admin.tap(invite);
  await admin.fill(form+' [name=name]','Caja móvil');
  await admin.fill(form+' [name=email]',staffEmail);
  assert.equal(await admin.inputValue(form+' [name=role]'),'OPERATOR');
  await fit(admin);
  await admin.locator(form+' .team-help summary').tap();
  await fit(admin);
  const invitation=await submit(admin,form,team);
  const {userId}=await invitation.json();
  assert(userId);
  step='leer el enlace de activación';
  const link=new URL(await admin.inputValue('#detail input[readonly]'));
  assert(link.origin===origin&&link.pathname==='/app'&&/^#equipo=[\w-]{43}$/.test(link.hash));
  await fit(admin);

  step='activar el acceso del cajero';
  const cashier=await mobile();
  await cashier.goto(link.href);
  await cashier.locator('#login [name=confirm]').waitFor();
  assert(!new URL(cashier.url()).hash,'No se eliminó el fragmento privado');
  await cashier.fill('#login [name=password]',staffPassword);
  await cashier.fill('#login [name=confirm]',staffPassword);
  await fit(cashier);
  await submit(cashier,'#login','/auth/team-activate');
  step='ingresar al evento del cajero';
  const eventCard=cashier.locator('.event-card[href*="'+eventId+'"]');
  await eventCard.waitFor();
  assert.equal(await cashier.locator('.event-card').count(),1);
  await eventCard.tap();
  await cashier.locator('.mobile-menu').waitFor();
  assert.equal(await cashier.locator('a[href*="vista=usuarios"]').count(),0);
  step='bloquear la administración desde la URL';
  await cashier.goto(view('usuarios'));
  await cashier.getByText('Permiso insuficiente.',{exact:true}).waitFor();
  assert.equal(await cashier.locator('[data-team]').count(),0);
  step='acceder a Caja desde el menú del cajero';
  await cashier.tap('.mobile-menu');
  await cashier.locator('.rail a[href*="vista=caja"]').tap();
  await cashier.locator('.cash-desk [data-shift="OPEN"]').waitFor();
  assert.equal(await cashier.locator('[data-shift="IN"],[data-shift="OUT"]').count(),0);
  await fit(cashier);
  step='revisar permisos de productos, compras y ventas';
  for(const [viewName,selector] of [['inventario','[data-load-products]'],['compras','[data-buy]'],['ventas','[data-refund]']]){
    await cashier.goto(view(viewName));
    await cashier.locator('.team-self').waitFor({state:'attached'});
    assert.equal(await cashier.locator(selector).count(),0);
  }
  await cashier.goto(view('caja'));
  await cashier.locator('.cash-desk').waitFor();

  // Las dos pestañas comparten cookie. La primera conserva la identidad de su panel.
  step='rechazar una acción si cambió la sesión en otra pestaña';
  const other=await cashier.context().newPage();
  await other.goto(origin+'/app');
  await other.locator('.event-card').waitFor();
  await loginInOtherTab(other,'admin',ownerPassword);
  const [blocked]=await Promise.all([
    cashier.waitForResponse(r=>r.url().startsWith(origin+'/auth/appearance/')&&r.request().method()==='PUT'),
    cashier.tap('.topbar [data-theme]')
  ]);
  assert.equal(await blocked.request().headerValue('x-tuki-user'),userId);
  assert.equal(blocked.status(),401);
  await cashier.waitForURL(origin+'/app');
  await cashier.locator('.event-card').waitFor();
  await loginInOtherTab(other,staffEmail,staffPassword);
  await other.close();
  await cashier.goto(view('caja'));
  await cashier.locator('.cash-desk').waitFor();
  assert.equal(await status(cashier),200);

  step='suspender al cajero activo';
  await admin.reload();
  await admin.tap('[data-team="suspend"][data-user="'+userId+'"]');
  await admin.locator(form).waitFor();
  await fit(admin);
  await submit(admin,form,team);
  step='verificar la revocación en el otro dispositivo';
  assert.equal(await status(cashier),401);
  assert.equal(await status(admin),200);
  step='restablecer el acceso, cambiar a solo lectura y consultar los movimientos';
  const manage=async action=>{
    step='gestionar acceso · '+action;
    await admin.tap('[data-team="'+action+'"][data-user="'+userId+'"]');
    await admin.locator(form).waitFor();
    if(action==='role')await admin.selectOption(form+' select','VIEWER');
    await submit(admin,form,team);
    await admin.locator(form).waitFor({state:'hidden'});
  };
  await manage('restore');
  await manage('role');
  step='comprobar solo lectura en Caja y Punto de venta';
  await loginInOtherTab(cashier,staffEmail,staffPassword);
  await cashier.goto(view('caja'));
  await cashier.locator('.cash-desk').waitFor();
  assert.equal(await cashier.locator('[data-shift]').count(),0);
  assert.equal(await cashier.locator('a[href*="vista=venta&"]').count(),0);
  await cashier.goto(view('venta'));
  await cashier.getByText('Permiso insuficiente.',{exact:true}).waitFor();

  await admin.reload();
  step='revisar Usuarios en escritorio y tema oscuro';
  await admin.locator('.team-head').waitFor();
  await admin.tap('.topbar [data-theme]');
  await fit(admin);
  await admin.setViewportSize({width:1280,height:800});
  await fit(admin);
  const activity=admin.locator('.team-ops').first();
  if(await activity.count()){
    step='abrir la actividad filtrada por persona';
    const responsible=new URL(await activity.getAttribute('href'),origin).searchParams.get('responsable');
    await activity.click();
    await admin.locator('#operator-filter').waitFor();
    assert.equal(await admin.inputValue('#operator-filter'),responsible);
    await admin.setViewportSize({width:390,height:844});
    await fit(admin);
  }
  assert.equal(pageErrors,0);
  console.log('OK · equipo móvil a 390 px, activación privada, permisos de caja, cambio de sesión entre pestañas y suspensión.');
}catch(error){
  // Playwright puede incluir valores de los formularios y direcciones privadas al describir un fallo.
  const detail=error.name==='AssertionError'?error.message:error.name;
  throw Error('Equipo móvil · '+step+' · '+String(detail).replace(/[\w-]{43,}/g,'[privado]').slice(0,200));
}finally{
  try{await browser?.close();}
  finally{
    try{
      if(server&&server.exitCode===null&&server.signalCode===null){
        const stopped=once(server,'exit');server.kill();await stopped;
      }
      if(created){
        await db.query("UPDATE more_price.users SET status='DISABLED' WHERE email=ANY($1::text[])",[[email,staffEmail]]);
        await db.query('DELETE FROM more_price.platform_admins WHERE user_id=$1',[owner]);
      }
    }finally{await db.end();}
  }
}
