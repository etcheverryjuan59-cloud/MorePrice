import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

// Prueba aislada. La demo conserva las operaciones en memoria hasta cerrar la página.
const browser = await chromium.launch({
  headless: true,
  args: ['--disable-gpu'],
  executablePath: process.env.MORE_PRICE_CHROMIUM,
  channel: !process.env.MORE_PRICE_CHROMIUM && process.platform === 'win32' ? 'msedge' : undefined
});
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, locale: 'es-UY'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, route => route.abort());
  await page.goto(new URL('../public/tuki/index.html', import.meta.url).href, {timeout: 90000});
  const click = selector => page.locator(selector).click();
  const action = name => click(`[data-click="${name}()"]`);
  const section = name => click(`[data-section="${name}"]`);
  const submit = form => click(`#${form} button[type=submit]`);
  const fill = async fields => {
    for (const [id, value] of Object.entries(fields)) await page.fill('#' + id, value);
  };
  const stock = () => page.evaluate(() => products.find(p => p.sku === 'CC-500')?.stock);
  const movements = page.locator('#cajaMovements tbody tr');
  const balance = () => page.locator('#section-caja .stat-card strong').first().textContent();
  await click('#loginBtn');

  await section('proveedores');
  await action('openProveedorModal');
  await action('importProveedorCatalog');
  await click('#modalProveedor [data-click^="closeModal"]');
  await action('openProveedorModal');
  await fill({provName: 'Proveedor sin catálogo'});
  await submit('provForm');
  await fill({provSearch: 'sin catálogo'});
  await page.selectOption('#supplierFilter', 'empty');
  assert.equal(await page.locator('#proveedoresGrid tbody tr').count(), 1);
  assert.equal(await page.evaluate(() => proveedores.at(-1).catalog.length), 0);

  await page.selectOption('#supplierFilter', 'catalog');
  await fill({provSearch: 'FEMSA'});
  const supplierAction = name => click(`#proveedoresGrid [data-click^="${name}("]`);
  await supplierAction('importToInventory');
  await supplierAction('importToInventory');
  assert.equal(await stock(), 0);
  assert.equal(await page.evaluate(() => products.filter(p => p.sku === 'CC-500').length), 1);
  const count = await movements.count();
  const initialBalance = await balance();
  const buy = async qty => {
    await supplierAction('buyFrom');
    await page.locator('.compra-item').first().check();
    await page.locator('.compra-qty').first().fill(qty);
  };
  await buy('3');
  await click('#modalCompra [data-click^="closeModal"]');
  assert.equal(await stock(), 0);
  await buy('3');
  await page.locator('.compra-item').nth(1).check();
  await page.locator('.compra-qty').nth(1).fill('');
  await submit('compraForm');
  assert.equal(await stock(), 0);
  assert.equal(await balance(), initialBalance);
  await page.locator('.compra-item').nth(1).uncheck();
  await submit('compraForm');
  assert.equal(await stock(), 3);
  await section('caja');
  const id = await page.evaluate(() => compras[0].id);
  assert.equal(await movements.count(), count + 1);
  assert.match(await movements.filter({hasText: id}).innerText(), /Egreso.*-540/);
  assert.notEqual(await balance(), initialBalance);
  const afterCashPurchase = await balance();
  await section('proveedores');
  await buy('2');
  await page.selectOption('#compraTipo', 'sponsor');
  assert.equal(await page.inputValue('#compraPago'), 'sin_pago');
  await submit('compraForm');
  assert.equal(await stock(), 5);
  assert.equal(await movements.count(), count + 1);
  assert.equal(await balance(), afterCashPurchase);
  assert.equal(await page.evaluate(() => compras[0].total), 0);
  await buy('1');
  assert.equal(await page.inputValue('#compraPago'), 'efectivo');
  await page.selectOption('#compraPago', 'credito');
  await page.selectOption('#compraTipo', 'sponsor');
  await page.selectOption('#compraTipo', 'surtido');
  assert.equal(await page.inputValue('#compraPago'), 'credito');
  await submit('compraForm');
  assert.equal(await stock(), 6);
  assert.equal(await balance(), afterCashPurchase);
  assert.equal(await movements.count(), count + 1);
  await section('compras');
  await page.selectOption('#compraFilter', 'sponsor');
  await page.selectOption('#purchasePeriod', '7');
  assert.equal(await page.locator('#comprasList tbody tr').count(), 1);
  console.log('OK · cancelación, catálogo sin duplicados, compras, inventario, egresos y filtros');

  await section('inventory');
  await action('openProductModal');
  await fill({prodSku: 'cc-500', prodName: 'Producto de prueba', prodPrice: '70', prodCost: '15', prodStock: '4'});
  await submit('productForm');
  assert.ok(await page.isVisible('#modalProduct'));
  await fill({prodSku: 'QA-045', prodStock: '-1'});
  await submit('productForm');
  assert.ok(await page.isVisible('#modalProduct'));
  await fill({prodStock: '4', prodPrice: '-1'});
  await submit('productForm');
  assert.ok(await page.isVisible('#modalProduct'));
  await fill({prodPrice: '70'});
  await submit('productForm');
  await fill({invSearch: 'QA-045'});
  await page.selectOption('#invStockFilter', 'low');
  const edit = () => click('#inventoryGrid [data-click^="editProduct("]');
  const add = () => click('#posProductsGrid .product-card');
  await section('pos');
  await fill({posSearch: 'QA-045'});
  await add();
  await add();
  assert.equal(await page.textContent('#cartTotal'), '$170,80');
  await section('inventory');
  await edit();
  await fill({prodPrice: '90', prodStock: '1', prodName: 'Producto editado'});
  await submit('productForm');
  await section('pos');
  assert.equal(await page.textContent('#cartTotal'), '$109,80');
  assert.equal(await page.textContent('#dockTotal'), '$109,80');
  assert.match(await page.textContent('#dockUnits'), /1 artículo /);
  assert.match(await page.textContent('#cartItems'), /Producto editado/);
  await add();
  assert.equal(await page.textContent('#cartTotal'), '$109,80');
  await action('finalizeSale');
  assert.deepEqual(await page.evaluate(() => [ventas[0].items[0].price, ventas[0].total,
    products.find(p => p.sku === 'QA-045').stock, cart.length]), [90, 109.8, 0, 0]);
  assert.equal(await page.locator('#posProductsGrid .product-card').count(), 0);
  assert.equal(await movements.count(), count + 2);
  await section('inventory');
  await page.selectOption('#invStockFilter', 'out');
  await edit();
  await fill({prodPrice: '120', prodStock: '2'});
  await submit('productForm');
  await section('pos');
  await add();
  await section('inventory');
  await page.selectOption('#invStockFilter', 'in');
  page.once('dialog', d => d.accept());
  await click('#inventoryGrid [data-click^="deleteProduct("]');
  assert.equal(await page.textContent('#dockTotal'), '$0,00');
  assert.deepEqual(await page.evaluate(() => [cart.length, ventas[0].items[0].price, ventas[0].total]), [0, 90, 109.8]);
  assert.deepEqual(errors, []);
  console.log('OK · validaciones, cambios de precio y stock, cobro, eliminación e historial');
} finally {
  await browser.close();
}
