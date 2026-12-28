import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {chromium} from 'playwright-core';
import * as XLSX from 'xlsx';
import {buildReport} from '../public/tuki/reports.js';

// No redondear cifras largas ni interpretar texto de usuario como fórmulas.
const synthetic={view:'inventario',w:{event:{name:'Prueba'},products:[{
  id:'p',sku:'00017',name:'=1+1',quantity:'123456789123456.123',soldQuantity:'2.500',price:'100.4321'
}]}};
const roundTrip=XLSX.read(XLSX.write(buildReport(synthetic,XLSX),{type:'buffer',bookType:'xlsx'})).Sheets.Inventario;
assert.equal(roundTrip.E2.v,'123456789123456.123');
assert.equal(roundTrip.F2.v,2.5);
assert.equal(roundTrip.B2.v,'00017');
assert.equal(roundTrip.C2.v,'=1+1');
assert.equal(roundTrip.C2.f,undefined);
const op={id:'a',at:'2000-01-01T03:00:00Z',saleId:'ticket',cash:[{type:'CASH'}],items:[],payments:[],stock:[],currency:'UYU'};
const state={view:'ventas',period:'hoy',filter:'',w:{event:{name:'Prueba',currency:'UYU'},operations:[op,{...op,id:'b',at:new Date()}]}};
assert.equal(XLSX.utils.sheet_to_json(buildReport(state,XLSX).Sheets.Ventas).length,1);
assert.equal(XLSX.utils.sheet_to_json(buildReport({...state,view:'caja',filter:'saldo'},XLSX).Sheets.Caja).length,2);

// Dos personas homónimas deben poder conciliar sus movimientos por separado.
const staff={...state,view:'movimientos',period:'evento',responsible:'uno',w:{...state.w,drinks:{live:true},
  operations:['uno','dos'].map(id=>({...op,id,operator:'Caja',operatorId:id,type:'SALE'}))}};
const staffBook=buildReport(staff,XLSX);
for(const sheet of ['Operaciones','Movimientos']){
  const rows=XLSX.utils.sheet_to_json(staffBook.Sheets[sheet]);
  assert.equal(rows.length,1);
  assert.equal(rows[0]['ID de responsable'],'uno');
}
const database=new URL(process.env.DATABASE_URL);
assert.equal(database.hostname,'127.0.0.1');
assert.equal(database.port,'55439');
assert.equal(database.pathname,'/more_price_test');
const pool=new pg.Pool({connectionString:database.href});
const password=randomBytes(24).toString('base64url');
const origin='http://127.0.0.1:18993';
const env={...process.env,PORT:'18993',MORE_PRICE_ORIGIN:origin,MORE_PRICE_TEST_FIXTURES:'1',
  MORE_PRICE_ADMIN_PASSWORD:password,MORE_PRICE_OP_PASSWORD:password,MORE_PRICE_LECTOR_PASSWORD:password};
delete env.DATABASE_URL_UNPOOLED;
env.MORE_PRICE_FIXTURE_DATABASE='more_price_test';
let browser,server;
try{
  const fixture=JSON.parse(execFileSync(process.execPath,['--experimental-transform-types','backend/seed-acceptance.mjs'],{env,encoding:'utf8',windowsHide:true}));
  const event=fixture.eventId;
  const sku='000-'+event;
  const {rows:[water]}=await pool.query("UPDATE more_price.products AS p SET sku=$2 FROM more_price.event_products ep WHERE ep.event_id=$1 AND ep.product_id=p.id AND p.name='Agua mineral' RETURNING p.id",[event,sku]);
  server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{env,windowsHide:true,stdio:['ignore','pipe','inherit']});
  await once(server.stdout,'data');
  browser=await chromium.launch({channel:'msedge',args:['--disable-gpu']});
  const page=await browser.newPage({viewport:{width:320,height:680},hasTouch:true,isMobile:true});
  page.setDefaultNavigationTimeout(90000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const navigate=async view=>{
    await page.goto(origin+'/app?evento='+event+'&vista='+view,{waitUntil:'domcontentloaded'});
    await page.locator('.live').waitFor();
  };
  const snapshot=async()=>{
    const response=await page.request.get(origin+'/events/'+event+'/workspace');
    assert.equal(response.status(),200);
    return response.json();
  };
  const download=async locator=>{
    const [file]=await Promise.all([page.waitForEvent('download'),locator.click()]);
    return readFile(await file.path());
  };
  await page.goto(origin+'/app',{waitUntil:'domcontentloaded'});
  await page.fill('#login [name=email]',fixture.users.admin.email);
  await page.fill('#login [name=password]',password);
  await page.click('#login button[type=submit]');
  await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
  await navigate('venta');
  await page.fill('#search',sku);
  assert.equal(await page.locator('.product').count(),1);
  await page.locator('.product [data-add]').tap();
  await page.locator('[data-cart]').tap();
  await page.locator('.order-sheet [data-pay]').tap();
  await page.getByRole('heading',{name:'Venta confirmada'}).waitFor();
  const before=await snapshot();
  assert.equal(Number(before.products.find(p=>p.id===water.id).quantity),9);
  assert.equal(Number(before.accounts[0].balance),100);
  const sale=before.operations.find(o=>o.saleId);
  const ticket=await download(page.locator('.order-sheet [data-ticket]'));
  assert.equal(ticket.subarray(0,5).toString(),'%PDF-');
  for(const view of ['inventario','ventas','caja','movimientos']){
    await navigate(view);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'desborde en '+view);
    const report=XLSX.read(await download(page.locator('[data-export]')));
    const rows=sheet=>XLSX.utils.sheet_to_json(report.Sheets[sheet]);
    if(view==='inventario'){
      const product=rows('Inventario').find(row=>row['Código']===sku);
      assert.equal(product['Stock actual'],9);
      assert.equal(product.Vendido,1);
      assert.equal(rows('Inventario').length,before.products.length);
    }else if(view==='ventas'){
      assert.equal(rows('Ventas')[0].Ticket,sale.saleId);
      assert.equal(rows('Ventas')[0].Total,100);
      assert.equal(rows('Artículos')[0].Producto,'Agua mineral');
      assert.equal(rows('Cobros')[0].Importe,100);
      await page.locator('[data-op]').first().click();
      assert.equal((await download(page.locator('#detail [data-ticket]'))).subarray(0,5).toString(),'%PDF-');
    }else if(view==='caja'){
      assert.deepEqual(rows('Caja').map(row=>[row.Antes,row['Variación'],row['Después']]),[[0,100,100]]);
    }else{
      const moves=rows('Movimientos').filter(row=>row['Operación']===sale.id);
      assert.deepEqual(moves.map(row=>[row['Ámbito'],row['Variación']]),[['STOCK',-1],['CAJA',100]]);
      assert.equal(rows('Operaciones').length,before.operations.length);
    }
    console.log(view, report.SheetNames);
  }
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(errors,[]);
  console.log('OK: búsqueda SKU, 4 Excel, 2 tickets PDF, stock 9 y caja 100 intactos tras descargar');
}finally{
  await browser?.close();
  server?.kill();
  await pool.end();
}
