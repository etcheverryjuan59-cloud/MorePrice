import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';

const origin = new URL(process.env.MORE_PRICE_ORIGIN || 'http://127.0.0.1:8791');
const fixture = JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE, 'utf8'));
const evidence = resolve(process.env.MORE_PRICE_QA_DIR || 'docs/evidencia');
const browser = await chromium.launch({
  executablePath:process.env.MORE_PRICE_CHROMIUM,headless:true,args:['--disable-gpu'],
  channel:!process.env.MORE_PRICE_CHROMIUM&&process.platform==='win32'?'msedge':undefined,
});
const errors = [];
const timings = [];
function protectedHeaders(request) {
  const headers = request.headers();
  if (process.env.VERCEL_OIDC_TOKEN && new URL(request.url()).origin === origin.origin && origin.protocol === 'https:') {
    headers['x-vercel-trusted-oidc-idp-token'] = process.env.VERCEL_OIDC_TOKEN;
  }
  return headers;
}
const sizes = {escritorio:[1440,960],tablet:[834,1112],movil:[390,844]};
const eventUrl = new URL('/app?evento='+fixture.eventId,origin);
const salePath = '/events/'+fixture.eventId+'/sales/cash';
await mkdir(evidence,{recursive:true});
async function signIn(role, touch = false) {
  const context = await browser.newContext({viewport:{width:1440,height:960},locale:'es-UY',hasTouch:touch});
  if (process.env.VERCEL_OIDC_TOKEN && origin.protocol === 'https:') {
    await context.route(origin.origin+'/**',route=>route.continue({
      headers:protectedHeaders(route.request()),
    }));
  }
  if (process.env.MORE_PRICE_PREVIEW_COOKIE) {
    await context.addCookies([{name:'_vercel_jwt',value:process.env.MORE_PRICE_PREVIEW_COOKIE,
      url:origin.origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(90000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('requestfinished',request=>{
    const path = new URL(request.url()).pathname;
    if (new URL(request.url()).origin !== origin.origin || !path.startsWith('/events')) return;
    const timing = request.timing();
    timings.push({path,method:request.method(),milliseconds:Math.round(timing.responseEnd)});
  });
  await page.goto(new URL('/app',origin).href);
  await page.locator('#login [name=email]').fill(fixture.users[role].email);
  await page.locator('#login [name=password]').fill(process.env['MORE_PRICE_'+role.toUpperCase()+'_PASSWORD']);
  const [login] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/auth/login'),
    page.locator('#login button[type=submit]').click()
  ]);
  assert.equal(login.status(), 200, role + ' · HTTP ' + login.status());
  await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
  return page;
}
async function capture(page,name,size) {
  const [width,height]=sizes[size];
  await page.setViewportSize({width,height});
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' tiene desborde en '+size);
  await page.screenshot({path:resolve(evidence,name+'-'+size+'.png'),animations:'disabled',fullPage:true});
}
try {
  const admin=await signIn('admin');
  await admin.locator('.event-card[href*="'+fixture.eventId+'"]').click();
  await admin.getByRole('link',{name:'Usuarios',exact:true}).click();
  for (const [key,role] of [['op','OPERATOR'],['lector','VIEWER']]) {
    const form=admin.locator('#access');
    await form.locator('[name=email]').fill(fixture.users[key].email);
    await form.locator('[name=role]').selectOption(role);
    const [response] = await Promise.all([
      admin.waitForResponse(r=>r.url().endsWith('/access') && r.request().method()==='PUT'),
      form.getByRole('button').click(),
    ]);
    assert.equal(response.status(),200);
    await admin.getByRole('cell',{name:fixture.users[key].email}).waitFor();
  }
  await admin.locator('.rail [href*="vista=resumen"]').click();
  const op=await signIn('op',true);
  await op.locator('.event-card[href*="'+fixture.eventId+'"]').click();
  await op.getByRole('heading',{name:'Punto de venta',exact:true}).waitFor();
  const water=op.locator('.product').filter({hasText:'Agua mineral'});
  await water.tap();
  await water.tap();
  await op.locator('.sum').filter({hasText:'200'}).waitFor();
  for (const size of Object.keys(sizes)) await capture(op,'punto-de-venta',size);
  await op.locator('[data-cart]').tap();
  await op.locator('.order-sheet[open] .sum').filter({hasText:'200'}).waitFor();
  let firstKey, recoveredKey, firstSale, secondSale;
  await op.route('**'+salePath,async route=>{
    if (!firstKey) {
      firstKey=route.request().headers()['idempotency-key'];
      const resp=await route.fetch({headers:protectedHeaders(route.request()),maxRedirects:0});
      assert.equal(resp.status(),200);
      firstSale=await resp.json();
      await route.abort('connectionreset');
    } else {
      recoveredKey=route.request().headers()['idempotency-key'];
      await route.fallback();
    }
  });
  await op.locator('[data-pay]').tap();
  await op.getByRole('button',{name:'Recuperar confirmación'}).waitFor({state:'visible'});
  await op.locator('[data-pay]:enabled').waitFor();
  await op.reload();
  await op.locator('[data-cart]').tap();
  const [retried]=await Promise.all([
    op.waitForResponse(r=>new URL(r.url()).pathname===salePath),
    op.getByRole('button',{name:'Recuperar confirmación'}).tap(),
  ]);
  assert.equal(retried.status(),200);
  secondSale=await retried.json();
  assert.equal(firstKey,recoveredKey);
  assert.deepEqual(firstSale,secondSale);
  await op.getByRole('heading',{name:'Venta confirmada'}).waitFor();
  await op.getByText(firstSale.operationId,{exact:true}).waitFor();
  await capture(op,'confirmacion','movil');
  const ref=op.locator('.order-sheet .ref');
  await op.locator('html').evaluate(el=>el.dataset.theme='dark');
  await capture(op,'confirmacion-oscura','movil');
  assert(await ref.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await op.locator('html').evaluate(el=>el.dataset.theme='light');
  await op.getByRole('button',{name:'Nueva venta'}).tap();
  await water.filter({hasText:'8 disponibles'}).waitFor();
  await op.context().close();
  // A second signed-in browser represents the organizer. Wait for the
  // automatic refresh without navigating, reopening or reloading its page.
  await admin.bringToFront();
  const metrics=admin.locator('.content > .cards .metric .number:visible');
  await metrics.first().filter({hasText:'200'}).waitFor({timeout:35000});
  assert.deepEqual((await metrics.allTextContents()).map(v=>v.replace(/\s+/g,'')),['UYU200','UYU200','UYU200']);
  for (const size of Object.keys(sizes)) await capture(admin,'panel',size);
  await admin.locator('.hourly-mobile').waitFor();
  assert.equal(await admin.locator('.hourly-mobile circle').count(),1);
  await admin.locator('html').evaluate(el=>el.dataset.theme='dark');
  await admin.setViewportSize({width:320,height:640});
  assert(await admin.locator('.hourly-mobile').evaluate(svg=>{
    const box=svg.getBoundingClientRect();
    return [...svg.querySelectorAll('text')].every(label=>{
      const rect=label.getBoundingClientRect();
      return rect.left>=box.left && rect.right<=box.right && rect.height>=10;
    });
  }),'las etiquetas del gráfico deben poder leerse a 320 px');
  await capture(admin,'panel-oscuro','movil');
  await admin.locator('html').evaluate(el=>el.dataset.theme='light');
  await admin.setViewportSize({width:1440,height:960});
  await admin.locator('.hourly-mobile').waitFor({state:'detached'});
  await admin.getByRole('button',{name:/Venta en efectivo/}).click();
  const dialog=admin.getByRole('dialog');
  const detail=await dialog.innerText();
  for(const expected of ['Noche en la Rambla','Barra principal','Agua mineral','Efectivo','Movimiento de stock','Movimiento de caja',firstSale.operationId]) assert(detail.toLocaleLowerCase().includes(expected.toLocaleLowerCase()),expected);
  assert.match(detail,/10\s+-2\s+8/);
  await dialog.getByRole('button',{name:'Cerrar'}).click();
  await admin.getByRole('link',{name:/Saldo de caja/}).click();
  await admin.getByRole('heading',{name:'Movimientos que componen el saldo actual'}).waitFor();
  const viewer=await signIn('lector');
  await viewer.locator('.event-card[href*="'+fixture.eventId+'"]').click();
  await viewer.locator('.layout').waitFor();
  assert.equal(await viewer.locator('nav').getByRole('link',{name:'Punto de venta'}).count(),0);
  await viewer.getByRole('button',{name:/Venta en efectivo/}).click();
  await viewer.getByRole('dialog').getByText(firstSale.operationId,{exact:true}).waitFor();
  const forbidden=new URL(eventUrl);forbidden.searchParams.set('vista','venta');
  await viewer.goto(forbidden.href);
  await viewer.getByText('Permiso insuficiente.').waitFor();
  await viewer.context().close();
  await admin.locator('.rail [href*="vista=inventario"]').click();
  const waterRow=admin.getByRole('row').filter({hasText:'Agua mineral'});
  await waterRow.getByRole('button',{name:'Ver producto'}).click();
  const form=admin.locator('#restock');
  await form.getByLabel('Unidades').fill('3.250');
  await form.getByLabel('Motivo').fill('Reposición de prueba de la barra');
  const receiptPath='/events/'+fixture.eventId+'/inventory/receipts';
  let receiptKey, firstReceipt;
  await admin.route('**'+receiptPath,async route=>{
    if (receiptKey) return route.fallback();
    receiptKey=route.request().headers()['idempotency-key'];
    assert.ok(receiptKey);
    const saved=await route.fetch({headers:protectedHeaders(route.request()),maxRedirects:0});
    assert.equal(saved.status(),200);
    firstReceipt=await saved.json();
    await route.abort('connectionreset');
  });
  await form.getByRole('button',{name:'Confirmar reposición'}).click();
  await form.getByRole('button',{name:'Recuperar confirmación'}).waitFor();
  await admin.reload();
  await waterRow.getByRole('button',{name:'Recuperar reposición'}).click();
  assert.equal(await form.getByLabel('Unidades').inputValue(),'3.250');
  assert.equal(await form.getByLabel('Motivo').isEditable(),false);
  const [confirmed]=await Promise.all([
    admin.waitForResponse(r=>new URL(r.url()).pathname===receiptPath),
    form.getByRole('button',{name:'Recuperar confirmación'}).click(),
  ]);
  assert.equal(confirmed.status(),200);
  assert.equal(confirmed.request().headers()['idempotency-key'],receiptKey);
  assert.deepEqual(await confirmed.json(),firstReceipt);
  assert.deepEqual([firstReceipt.quantityBefore,firstReceipt.quantityAfter],['8.000','11.250']);
  await waterRow.getByText('11,25 ud.').waitFor();
  const snapshot=await admin.evaluate(async path=>{
    const res=await fetch(path);
    if(!res.ok)throw new Error('Falló la lectura del inventario');
    return res.json();
  },'/events/'+fixture.eventId+'/workspace');
  const restocks=snapshot.operations.filter(o=>o.type==='STOCK_RECEIPT');
  assert.equal(restocks.length,1);
  assert.equal(restocks[0].id,firstReceipt.operationId);
  assert.equal(restocks[0].stock.length,1);
  assert.equal(restocks[0].cash.length,0);
  const saleAccount=snapshot.operations.find(o=>o.id===firstSale.operationId).payments[0].accountId;
  assert.equal(snapshot.accounts.find(a=>a.id===saleAccount).balance,'200.0000');
  assert.deepEqual(errors,[]);
  const result={event:fixture.eventId,operation:firstSale.operationId,sale:firstSale.saleId,total:firstSale.total,currency:firstSale.currency,stock:[10,8,11.25],restock:firstReceipt.operationId,verified:['Autorización desde UI','Venta táctil','Pérdida de respuesta después del COMMIT','Recarga y reintento con la misma clave y venta','Actualización del organizador sin recargar','Detalle de operación y caja','Consulta de lector y restricción POS','Reposición fraccionaria recuperada al recargar, con un movimiento y sin alterar caja'],viewports:sizes,browser:browser.version()};
  await writeFile(resolve(evidence,'interfaz.json'),JSON.stringify(result,null,2)+'\n');
  await writeFile(resolve(evidence,'tiempos.json'),JSON.stringify(timings,null,2)+'\n');
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
