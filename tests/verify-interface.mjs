import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const requireBackend = createRequire(new URL('../backend/package.json', import.meta.url));
const { chromium } = requireBackend('playwright-core');
const origin = new URL(process.env.MORE_PRICE_ORIGIN || 'http://127.0.0.1:8791');
const fixture = JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE, 'utf8'));
const evidence = resolve(process.env.MORE_PRICE_QA_DIR || 'docs/evidencia');
const browser = await chromium.launch({executablePath:process.env.MORE_PRICE_CHROMIUM,headless:true});
const errors = [];
const sizes = {escritorio:[1440,960],tablet:[834,1112],movil:[390,844]};
const eventUrl = new URL('/app?evento='+fixture.eventId,origin);
const salePath = '/events/'+fixture.eventId+'/sales/cash';
await mkdir(evidence,{recursive:true});
async function signIn(role, touch = false) {
  const context = await browser.newContext({viewport:{width:1440,height:960},locale:'es-UY',hasTouch:touch});
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('/app',origin).href);
  await page.locator('#login [name=email]').fill(fixture.users[role].email);
  await page.locator('#login [name=password]').fill(process.env['MORE_PRICE_'+role.toUpperCase()+'_PASSWORD']);
  const [login] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/auth/login'),
    page.locator('#login button').click()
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
  await admin.getByRole('link',{name:'Resumen',exact:true}).click();
  const op=await signIn('op',true);
  await op.locator('.event-card[href*="'+fixture.eventId+'"]').click();
  await op.getByRole('heading',{name:'Punto de venta',exact:true}).waitFor();
  const water=op.locator('button.product').filter({hasText:'Agua mineral'});
  await water.tap();
  await water.tap();
  await op.locator('.sum').filter({hasText:'200'}).waitFor();
  for (const size of Object.keys(sizes)) await capture(op,'punto-de-venta',size);
  let firstKey, recoveredKey, firstSale, secondSale;
  await op.route('**'+salePath,async route=>{
    if (!firstKey) {
      firstKey=route.request().headers()['idempotency-key'];
      const resp=await route.fetch();
      assert.equal(resp.status(),200);
      firstSale=await resp.json();
      await route.abort('connectionreset');
    } else {
      recoveredKey=route.request().headers()['idempotency-key'];
      await route.continue();
    }
  });
  await op.locator('[data-pay]').tap();
  await op.getByRole('button',{name:'Recuperar confirmación'}).waitFor({state:'visible'});
  await op.locator('[data-pay]:enabled').waitFor();
  await op.reload();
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
  await op.getByRole('button',{name:'Nueva venta'}).tap();
  await water.filter({hasText:'8 disponibles'}).waitFor();
  // A second signed-in browser represents the organizer. Wait for the
  // automatic refresh without navigating, reopening or reloading its page.
  await admin.bringToFront();
  await admin.locator('.metric .number').first().filter({hasText:'200'}).waitFor({timeout:35000});
  assert.deepEqual((await admin.locator('.metric .number').allTextContents()).map(v=>v.replace(/\s+/g,'')),['UYU200','UYU200','UYU200']);
  for (const size of Object.keys(sizes)) await capture(admin,'panel',size);
  await admin.setViewportSize({width:1440,height:960});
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
  assert.deepEqual(errors,[]);
  const result={event:fixture.eventId,operation:firstSale.operationId,sale:firstSale.saleId,total:firstSale.total,currency:firstSale.currency,stock:[10,8],verified:['Autorización desde UI','Venta táctil','Pérdida de respuesta después del COMMIT','Recarga y reintento con la misma clave y venta','Actualización del organizador sin recargar','Detalle de operación y caja','Consulta de lector y restricción POS'],viewports:sizes,browser:browser.version()};
  await writeFile(resolve(evidence,'interfaz.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
