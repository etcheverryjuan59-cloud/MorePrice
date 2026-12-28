// Prueba de uso en contextos móviles independientes, únicamente en QA local.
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
const secondEmail='otra-caja-'+email;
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
  const menus=await cashier.locator('.rail nav a').evaluateAll(links=>links.map(a=>new URL(a.href).searchParams.get('vista')));
  assert.deepEqual(menus.sort(),['caja','venta','ventas']);
  const noReports=async page=>{
    assert.equal(await page.locator('[data-export],.cash-history,.cash-history-refunds,[data-team],[data-load-products],[data-buy],[data-refund],.live-analytics,#operator-filter').count(),0);
  };
  await noReports(cashier);
  for(const name of ['resumen','movimientos','inventario','compras','proveedores','cuentas','clientes','usuarios']){
    step='bloquear por URL directa · '+name;
    await cashier.goto(view(name));
    await cashier.getByText('Permiso insuficiente.',{exact:true}).waitFor();
    await noReports(cashier);
  }
  step='acceder a Caja desde el menú del cajero';
  await cashier.tap('.mobile-menu');
  await cashier.locator('.rail a[href*="vista=caja"]').tap();
  await cashier.locator('.cash-desk [data-shift="OPEN"]').waitFor();
  assert.equal(await cashier.locator('[data-shift="IN"],[data-shift="OUT"]').count(),0);
  await noReports(cashier);
  await fit(cashier);
  step='comprobar una segunda sesión operativa';
  const peer=await mobile();
  const peerPassword=secret();
  const localPost=async(page,path,data)=>{
    const r=await page.request.post(origin+path,{headers:{origin,'idempotency-key':randomUUID()},data});
    assert(r.ok(),'Falló la solicitud de QA · '+r.status());
    return r.json();
  };
  const invitationB=await localPost(admin,team,{action:'invite',name:'Segunda caja',role:'OPERATOR',email:secondEmail});
  await localPost(peer,'/auth/team-activate',{token:invitationB.token,password:peerPassword});
  await peer.goto(origin+'/app');
  await loginInOtherTab(peer,secondEmail,peerPassword);
  const base='/events/'+eventId;
  const state=async page=>{
    const r=await page.request.get(origin+base+'/workspace');
    assert(r.ok());
    return r.json();
  };
  const initialWorkspace=await state(admin);
  const initial=initialWorkspace.accounts[0];
  const article=initialWorkspace.products.find(p=>p.sku==='TB-CCO-600');
  assert(article&&Number(article.quantity)>=1);
  // Se cuenta exactamente el fondo del entorno local, sin cambiar el saldo.
  const pressShift=async action=>{
    const amount=String(Number(action==='OPEN'?initial.balance:(await state(cashier)).accounts[0].balance));
    await cashier.tap('[data-shift="'+action+'"]');
    assert.equal(await cashier.inputValue('#shift-amount'),'');
    await cashier.fill('#shift-amount',amount);
    if(action==='OPEN'){
      assert(await cashier.isDisabled('#review-shift'));
      await cashier.fill('#shift-reason','Fondo inicial de QA');
      assert.doesNotMatch(await cashier.innerText('#shift-impact'),/Saldo anterior|Ajuste inicial/);
    }
    await cashier.tap('#review-shift');
    if(action==='OPEN')assert.doesNotMatch(await cashier.innerText('#inbound'),/Saldo anterior|Ajuste inicial/);
    await cashier.tap('#confirm-shift');
    await cashier.locator('#inbound h2').filter({hasText:action==='OPEN'?'Turno abierto':'Turno cerrado'}).waitFor();
  };
  step='apertura privada del fondo';
  try{
    await pressShift('OPEN');
    await cashier.tap('#close-detail');
    await noReports(cashier);
    await fit(cashier);
    step='ocultar a la segunda caja nombres, saldos y comprobantes';
    await peer.goto(view('caja'));
    await peer.locator('.cash-desk').waitFor();
    assert.match(await peer.innerText('.cash-desk'),/Caja ocupada/i);
    assert.doesNotMatch(await peer.innerText('.cash-desk'),/Caja móvil|Efectivo esperado|Saldo en caja|Fondo inicial de QA/);
    assert.equal(await peer.locator('[data-shift],[data-shift-pdf],[data-shift-details],[data-op]').count(),0);
    await noReports(peer);
    await fit(peer);
    step='cobrar una venta propia desde el pedido móvil';
    await cashier.goto(view('venta'));
    await cashier.fill('#search',article.sku);
    await cashier.tap('.products [data-add="'+article.id+'"]');
    await cashier.tap('[data-cart]');
    await cashier.tap('.order-sheet [data-pay]');
    await cashier.locator('.order-sheet [data-ticket]').waitFor();
    const mine=(await state(cashier)).operations.filter(o=>o.saleId);
    assert.equal(mine.length,1);
    assert.equal(mine[0].operatorId,userId);
    assert.equal(mine[0].cash[0].sequence,'1');
    assert.equal(mine[0].cash[0].before,initial.balance);
    assert(!JSON.stringify(await state(peer)).includes(mine[0].saleId));
    await cashier.goto(view('caja'));
    await cashier.locator('.shift-entry[data-op="'+mine[0].id+'"]').waitFor();
    step='arqueo y PDF del cierre personal';
    await pressShift('CLOSE');
    const [pdf]=await Promise.all([cashier.waitForEvent('download'),cashier.tap('#inbound [data-shift-pdf]')]);
    assert.match(pdf.suggestedFilename(),/\.pdf$/i);
    assert.equal(await pdf.failure(),null);
    await cashier.tap('#close-detail');
    await peer.reload();
    await peer.locator('[data-shift="OPEN"]').waitFor();
    assert.equal(await peer.locator('[data-shift-pdf],[data-shift-details]').count(),0);
    await noReports(peer);
    assert.equal((await state(admin)).accounts[0].balance,mine[0].cash[0].after);
  }finally{
    // Si una aserción visual se interrumpe, cerrar solo el turno de esta cuenta de QA.
    const w=await state(cashier);
    const open=w.operations.find(o=>o.type==='CASH_OPEN'&&o.operatorId===userId&&o.shift.accountId===initial.id&&
      !w.operations.some(c=>c.type==='CASH_CLOSE'&&c.shift.shiftId===o.id));
    if(open)await localPost(cashier,base+'/cash-shifts',{action:'CLOSE',accountId:initial.id,shiftId:open.id,
      revision:w.accounts[0].revision,amount:w.accounts[0].balance});
    // Revertir solo el ticket de esta cuenta efímera desde un turno administrativo de QA.
    const ownSale=w.operations.find(o=>o.saleId&&o.operatorId===userId);
    if(ownSale){
      const current=await state(admin);
      const accountId=initial.id;
      const {shiftId}=await localPost(admin,base+'/cash-shifts',{action:'OPEN',accountId,
        version:current.accounts[0].version,amount:current.accounts[0].balance,
        previousCloseId:current.operations.find(o=>o.type==='CASH_CLOSE'&&o.shift.accountId===accountId)?.id});
      try{
        await localPost(admin,base+'/sales/'+ownSale.saleId+'/refunds',{kind:'RETURN',shiftId,accountId,
          previousCount:0,amount:ownSale.total,reason:'Restituir la venta de QA móvil',
          items:[{productId:article.id,quantity:'1',restock:true}]});
      }finally{
        const final=(await state(admin)).accounts[0];
        await localPost(admin,base+'/cash-shifts',{action:'CLOSE',accountId,shiftId,version:final.version,amount:final.balance});
      }
      const restored=await state(admin);
      assert.equal(restored.accounts[0].balance,initial.balance);
      assert.equal(restored.products.find(p=>p.id===article.id).quantity,article.quantity);
    }
  }
  step='Mis ventas no contiene tickets ajenos ni exportaciones';
  for(const page of [cashier,peer]){
    await page.goto(view('ventas'));
    await page.getByRole('heading',{name:'Mis ventas',exact:true}).waitFor();
    await noReports(page);
    assert.equal(await page.locator('.refund-sale [data-op]').count(),page===cashier?1:0);
    if(page===cashier){
      await page.tap('.refund-sale [data-op]');
      await noReports(page);
      const [ticket]=await Promise.all([page.waitForEvent('download'),page.tap('#detail [data-ticket]')]);
      assert.equal(await ticket.failure(),null);
      await page.tap('#close-detail');
    }
    await fit(page);
  }
  await peer.context().close();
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
  console.log('OK · dos cajeros a 390 px, apertura privada, cierre PDF propio, menú y enlaces protegidos, cambio de sesión, suspensión y lectura.');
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
        await db.query("UPDATE more_price.users SET status='DISABLED' WHERE email=ANY($1::text[])",[[email,staffEmail,secondEmail]]);
        await db.query('DELETE FROM more_price.platform_admins WHERE user_id=$1',[owner]);
      }
    }finally{await db.end();}
  }
}
