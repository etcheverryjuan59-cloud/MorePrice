import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { createLocalPool } from '../backend/local-pool.mjs';

// Run from the project root against the isolated local QA cluster only.
assert.equal(process.env.MORE_PRICE_PGPORT, '55439', 'Se requiere PostgreSQL local de QA');
const pool = createLocalPool();
const origin = 'http://127.0.0.1:18996';
const password = randomBytes(24).toString('base64url');
const viewer = { email: 'qa-' + randomUUID() + '@example.invalid', password: randomBytes(24).toString('base64url') };
const env = { ...process.env, PORT: '18996', MORE_PRICE_ORIGIN: origin, MORE_PRICE_TEST_FIXTURES: '1',
  MORE_PRICE_FIXTURE_DATABASE: 'more_price_test', MORE_PRICE_ADMIN_PASSWORD: password,
  MORE_PRICE_OP_PASSWORD: password, MORE_PRICE_LECTOR_PASSWORD: password };
for (const name of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'VERCEL', 'VERCEL_ENV']) delete env[name];
let server, browser;
try {
  const { rows: [target] } = await pool.query('SELECT current_database() AS db, inet_server_port() AS port');
  assert.deepEqual(target, { db: 'more_price_test', port: 55439 });
  const { users, eventId } = JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types', 'backend/seed-acceptance.mjs'], { env, encoding: 'utf8', windowsHide: true }));
  const { rows: [product] } = await pool.query(`
    SELECT p.id, i.quantity FROM more_price.products p JOIN more_price.inventory_states i ON i.product_id=p.id
    WHERE i.event_id=$1 AND p.name='Agua mineral'`, [eventId]);
  assert.equal(product.quantity, '10.000');
  const stock = async () => (await pool.query(`
    SELECT i.quantity, f.balance, count(*) FILTER (WHERE m.type='STOCK_RECEIPT')::int AS receipts
    FROM more_price.inventory_states i JOIN more_price.financial_states f ON f.event_id=i.event_id
    JOIN more_price.inventory_movements m ON m.event_id=i.event_id AND m.product_id=i.product_id
    WHERE i.event_id=$1 AND i.product_id=$2 GROUP BY i.quantity,f.balance`, [eventId, product.id])).rows[0];
  const before = await stock();
  assert.equal(before.receipts, 0);

  server = spawn(process.execPath, ['--experimental-transform-types', 'backend/start.mjs'],
    { env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw new Error('Falló el inicio local'); })]);
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true, args: ['--disable-gpu'], timeout: 90000 });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  page.setDefaultNavigationTimeout(90000);
  page.setDefaultTimeout(60000);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const view = name => page.goto(origin + '/app?evento=' + eventId + '&vista=' + name);
  const login = async (email, password) => {
    const app = await page.goto(origin + '/app');
    assert.equal(app.status(), 200);
    assert.match(await page.title(), /^Tuki/);
    await page.locator('#login [name=email]').fill(email);
    await page.locator('#login [name=password]').fill(password);
    await page.locator('#login button[type=submit]').click();
    await page.getByRole('heading', { name: 'Mis eventos' }).waitFor();
  };
  const checkRequest = async (selector, method, path, status) => {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + path && r.request().method() === method),
      page.locator(selector).tap(),
    ]);
    assert.equal(response.status(), status, path);
  };
  await login(users.admin.email, password);
  await view('usuarios');
  await page.locator('summary').filter({ hasText: 'Crear usuario de plataforma' }).tap();
  await page.locator('#newuser [name=displayName]').fill('Consulta QA');
  await page.locator('#newuser [name=email]').fill(viewer.email);
  await page.locator('#newuser [name=password]').fill(viewer.password);
  await checkRequest('#newuser button', 'POST', '/admin/users', 201);
  await page.locator('#notice').filter({ hasText: 'Usuario creado' }).waitFor();
  await page.locator('#access [name=email]').fill(viewer.email);
  await page.locator('#access [name=role]').selectOption('VIEWER');
  await checkRequest('#access button', 'PUT', '/admin/events/' + eventId + '/access', 200);
  await page.locator('tr').filter({ hasText: viewer.email }).filter({ hasText: 'Solo lectura' }).waitFor();

  const html = page.locator('html');
  const theme = (await html.getAttribute('data-theme')) === 'dark' ? 'light' : 'dark';
  await checkRequest('button[data-theme]', 'PUT', '/auth/appearance/' + theme, 200);
  await page.evaluate(() => localStorage.removeItem('tuki.theme'));
  await page.reload();
  await page.locator('#access').waitFor();
  assert.equal(await html.getAttribute('data-theme'), theme);
  assert.equal((await pool.query('SELECT appearance FROM more_price.users WHERE id=$1', [users.admin.id])).rows[0].appearance, theme);

  await view('inventario');
  const openProduct = page.locator('[data-product="' + product.id + '"]');
  await openProduct.tap();
  await page.locator('#restock [name=quantity]').fill('2.5');
  await page.locator('#restock [name=reason]').fill('Reposición de prueba');
  await checkRequest('#restock button', 'POST', '/events/' + eventId + '/inventory/receipts', 200);
  await page.locator('#notice').filter({ hasText: 'Reposición confirmada' }).waitFor();
  const after = { ...before, quantity: '12.500', receipts: 1 };
  assert.deepEqual(await stock(), after);

  await checkRequest('button[data-logout]', 'POST', '/auth/logout', 204);
  await page.locator('#login').waitFor();
  await login(viewer.email, viewer.password);
  await view('inventario');
  await openProduct.tap();
  await page.locator('#detail[open]').filter({ hasText: '12,5 unidades' }).waitFor();
  assert.equal(await page.locator('#restock, [data-import]').count(), 0);
  for (const name of ['usuarios', 'venta']) {
    await view(name);
    await page.getByText('Permiso insuficiente.', { exact: true }).waitFor();
    assert.equal(await page.locator('#access, #newuser, [data-pay]').count(), 0);
  }
  const blocked = await page.request.post(origin + '/events/' + eventId + '/inventory/receipts', {
    headers: { origin, 'idempotency-key': randomUUID() },
    data: { productId: product.id, quantity: '1', reason: 'Denegada para solo lectura' },
  });
  assert.equal(blocked.status(), 403);
  assert.deepEqual(await stock(), after);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ eventId, viewer: 'VIEWER', blocked: blocked.status(), theme,
    stockBefore: before.quantity, stockAfter: after.quantity, receipts: after.receipts, cashUnchanged: true }));
} finally {
  await browser?.close();
  server?.kill();
  await pool.end();
}
