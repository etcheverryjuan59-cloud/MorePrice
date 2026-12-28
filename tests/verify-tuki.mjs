// Ejecutar desde la raíz con el entorno del clúster de pruebas local ya cargado.
// Las pruebas crean sus propios eventos. No aceptar conexiones de Preview o producción.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';

const env={...process.env};
assert(!env.VERCEL && !env.VERCEL_ENV);
assert.equal(env.PGHOST,'127.0.0.1');
assert.equal(env.PGPORT,'55439');
assert.equal(env.MORE_PRICE_PGPORT,'55439');
assert.equal(env.PGDATABASE,'more_price_test');
const url=new URL(env.DATABASE_URL);
assert.equal(url.hostname,env.PGHOST);
assert.equal(url.port,env.PGPORT);
assert.equal(url.pathname,'/more_price_test');
assert(!url.search);
for(const key of ['DATABASE_URL_UNPOOLED','MORE_PRICE_HTTP_DATABASE_URL','MORE_PRICE_BACKEND',
  'MORE_PRICE_POS_PREVIEW','MORE_PRICE_IMPORT_PREVIEW','MORE_PRICE_QA_FIXTURE'])delete env[key];
env.MORE_PRICE_FIXTURE_DATABASE=env.PGDATABASE;
const db=new pg.Client({connectionString:env.DATABASE_URL});
await db.connect();
try{
  const {rows:[target]}=await db.query('SELECT current_database() AS db,inet_server_port() AS port');
  assert.deepEqual(target,{db:env.PGDATABASE,port:55439});
}finally{await db.end();}

const cases=[
  'tests/verify-pos-totals.mjs','backend/verify-import-engine.mjs','backend/verify-import-models.mjs',
  'backend/verify-products-prices.mjs','backend/verify-stock-adjustment.mjs','backend/verify-cash-api.mjs',
  'tests/verify-import-files.mjs','tests/verify-import-ui.mjs','tests/verify-admin-ui.mjs',
  'tests/verify-pos-ui.mjs','tests/verify-reports.mjs','tests/verify-demo-inventory.mjs','tests/verify-interface.mjs',
  'tests/verify-ticket.mjs','tests/verify-drink-shop.mjs','tests/verify-demo-drinks.mjs',
  'tests/verify-purchase-api.mjs','tests/verify-purchase-ui.mjs',
  'tests/verify-payables.mjs','tests/verify-supplier-api.mjs','tests/verify-credit-ui.mjs',
  'tests/verify-shift-api.mjs','tests/verify-shift-pdf.mjs','tests/verify-shift-ui.mjs',
  'tests/verify-refund-api.mjs','tests/verify-refund-pdf.mjs','tests/verify-refund-ui.mjs',
  'tests/verify-production-login.mjs','tests/verify-team-api.mjs','tests/verify-team-ui.mjs'
];
const selected=process.argv.slice(2);
delete env.TUKI_BEVERAGE_PREVIEW;
delete env.TUKI_BEVERAGE_ACCESS;
delete env.TUKI_SHIFT_EVENT;
for(const name of selected)assert(cases.includes(name),'Prueba desconocida: '+name);
function execute(name,capture=false,context=env){
  const result=spawnSync(process.execPath,['--experimental-transform-types',name],{
    env:context,windowsHide:true,encoding:'utf8',stdio:['ignore',capture?'pipe':'inherit','inherit']
  });
  if(result.error)throw result.error;
  assert.equal(result.status,0,name);
  return result.stdout;
}
async function verifySeeded(name){
  const dir=mkdtempSync(join(tmpdir(),'tuki-qa-'));
  const fixture=join(dir,'evento.json');
  env.MORE_PRICE_TEST_FIXTURES='1';
  env.MORE_PRICE_QA_FIXTURE=fixture;
  const keys=['ADMIN','OP','LECTOR'].map(role=>'MORE_PRICE_'+role+'_PASSWORD');
  for(const key of keys)env[key]=randomBytes(24).toString('base64url');
  let written=false,server;
  try{
    const seed=JSON.parse(execute('backend/seed-acceptance.mjs',true));
    writeFileSync(fixture,JSON.stringify(seed),{mode:0o600});
    written=true;
    if(name==='tests/verify-interface.mjs'){
      const context={...env,PORT:'18997',MORE_PRICE_ORIGIN:'http://127.0.0.1:18997',
        MORE_PRICE_QA_DIR:mkdtempSync(join(tmpdir(),'tuki-evidencia-'))};
      delete context.MORE_PRICE_PREVIEW_COOKIE;
      delete context.VERCEL_OIDC_TOKEN;
      server=spawn(process.execPath,['--experimental-transform-types','backend/start.mjs'],{
        env:context,windowsHide:true,stdio:['ignore','pipe','inherit']
      });
      await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw new Error('No se pudo iniciar el servidor local')})]);
      console.log('Evidencia',context.MORE_PRICE_QA_DIR);
      execute(name,false,context);
    }else execute(name);
  }finally{
    server?.kill();
    for(const key of [...keys,'MORE_PRICE_QA_FIXTURE','MORE_PRICE_TEST_FIXTURES'])delete env[key];
    if(written)unlinkSync(fixture);
    rmdirSync(dir);
  }
}
const failed=[];
const tests=selected.length?selected:cases;
// Un solo navegador a la vez para que la carga del equipo no invalide los tiempos de lectura.
for(const name of tests){
  console.log('▶',name);
  try{
    if(['tests/verify-import-ui.mjs','tests/verify-interface.mjs'].includes(name))await verifySeeded(name);
    else execute(name);
  }catch(error){
    console.error(error.message);
    failed.push(name);
  }
}
console.log(tests.length-failed.length,'de',tests.length,'pruebas aprobadas');
if(failed.length){console.error('Fallaron',failed);process.exitCode=1;}
