import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import * as XLSX from 'xlsx';

const browser=await chromium.launch({
  executablePath:process.env.MORE_PRICE_CHROMIUM,
  channel:!process.env.MORE_PRICE_CHROMIUM && process.platform==='win32'?'msedge':undefined,
  headless:true,args:['--disable-gpu']
});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'es-UY'});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.setDefaultNavigationTimeout(90000);
  await page.route(/^https?:/,route=>route.abort());
  await page.goto(new URL('../public/tuki/index.html?bebidas=1#entrar',import.meta.url).href);
  assert.deepEqual(errors,[]);
  const assertFits=async name=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
  const capture=async name=>{
    if(process.env.MORE_PRICE_QA_DIR)await page.screenshot({path:join(process.env.MORE_PRICE_QA_DIR,'bebidas-'+name+'.png')});
  };
  const section=async name=>{
    if(await page.locator('#menu').isVisible())await page.tap('#menu');
    await page.tap('[data-section="'+name+'"]');
    await page.locator('#section-'+name+':visible').waitFor();
    await assertFits(name);
  };
  const load=async selector=>page.locator(selector).first().evaluate(async image=>{
    await image.decode();return image.naturalWidth>0;
  });
  const info=await page.evaluate(()=>({
    product:products.find(p=>p.sku==='TB-CCO-600')?.id,
    client:TukiBebidas.customers[0],
    price:TukiBebidas.products.find(p=>p.sku==='TB-CCO-600').price,
    cost:TukiBebidas.products.find(p=>p.sku==='TB-CCO-600').cost,
    stock:TukiBebidas.products.find(p=>p.sku==='TB-CCO-600').stock,
    total:TukiBebidas.products.length,
    unique:new Set(products.map(p=>p.sku)).size,
    offers:proveedores.reduce((count,p)=>count+p.catalog.length,0),
    cash:total(cashRows())
  }));
  assert.equal(info.unique,info.total);
  assert.equal(info.offers,info.total);
  const stock=()=>page.evaluate(()=>inventoryBySku('TB-CCO-600').stock);
  const cash=()=>page.evaluate(()=>total(cashRows()));
  await section('proveedores');
  await page.fill('#provSearch','Coca-Cola Original 600 ml');
  assert.equal(await page.locator('[data-catalog]').count(),1);
  await page.tap('[data-catalog]');
  assert(await load('.drink-catalog img'));
  assert(await page.isDisabled('#drinkImport'));
  await capture('catalogo');
  await page.tap('#drinkPurchase');
  const entry=page.locator('[data-sku="TB-CCO-600"]');
  await entry.check();
  await entry.locator('..').locator('.compra-qty').fill('3');
  await page.selectOption('#compraPago','efectivo');
  await page.tap('#compraForm button[type=submit]');
  assert.equal(await stock(),info.stock+3);
  assert.equal(await cash(),info.cash-info.cost*3);
  console.log('OK · catálogos de proveedor, compras y egreso');
  await section('inventory');
  await page.fill('#invSearch','TB-CCO-600');
  assert(await load('#inventoryGrid img'));
  await section('clientes');
  await page.fill('#drinkCustomerSearch',info.client.email);
  assert.equal(await page.locator('[data-sell]').count(),1);
  await capture('cliente');
  const [excel]=await Promise.all([page.waitForEvent('download'),page.tap('#drinkCustomerExport')]);
  const book=XLSX.read(await readFile(await excel.path()));
  assert.equal(XLSX.utils.sheet_to_json(book.Sheets.Clientes)[0].Código,info.client.id);
  await page.tap('[data-sell]');
  await page.locator('#section-pos:visible').waitFor();
  await assertFits('pos');
  assert(await load('#posProductsGrid img'));
  await capture('pos');
  await page.fill('#posSearch','TB-CCO-600');
  assert.equal(await page.locator('[data-more]').count(),1);
  await page.tap('[data-more]');
  await page.tap('[data-more]');
  await page.tap('.order-dock button');
  assert.equal(await page.inputValue('#demoCustomer'),info.client.id);
  await capture('pedido');
  assert.equal(await page.evaluate(()=>Number(document.getElementById('cartTotal').innerText.replace(/\D/g,''))),info.price*2*100);
  await page.tap('#drinkSheet > button');
  await page.tap('.order-dock button');
  await page.tap('#drinkSheet [data-click="finalizeSale()"]');
  await page.locator('#detail[open]').waitFor();
  const sale=await page.evaluate(()=>ventas[0]);
  assert.equal(sale.customer,info.client.name);
  assert.equal(sale.total,info.price*2);
  assert.equal(Math.round((sale.subtotal+sale.iva)*100),sale.total*100);
  assert.equal(await stock(),info.stock+1);
  assert.equal(await cash(),info.cash-info.cost*3+info.price*2);
  const [ticket]=await Promise.all([page.waitForEvent('download'),page.tap('#detailBody .btn-primary')]);
  assert.equal((await readFile(await ticket.path())).subarray(0,5).toString(),'%PDF-');
  await page.tap('#detail > button');
  await section('ventas');
  await page.fill('#ventasSearch',info.client.name);
  assert((await page.innerText('#ventasTableBody')).includes(sale.id));
  await page.setViewportSize({width:320,height:640});
  for(const name of ['dashboard','pos','inventory','clientes','proveedores','compras','ventas'])await section(name);
  await page.setViewportSize({width:1440,height:900});
  await section('pos');
  await page.fill('#posSearch','');
  await capture('escritorio');
  assert.deepEqual(errors,[]);
  console.log('OK · '+info.total+' bebidas, IVA incluido, cliente, venta, Excel y ticket PDF');
}finally{await browser.close();}
