// Ejecutar desde la raíz con el entorno del clúster de pruebas local ya cargado.
// Las pruebas crean sus propios eventos. No aceptar conexiones de Preview o producción.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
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
  'tests/verify-pos-ui.mjs','tests/verify-reports.mjs','tests/verify-demo-inventory.mjs'
];
const selected=process.argv.slice(2);
for(const name of selected)assert(cases.includes(name),'Prueba desconocida: '+name);
function execute(name,capture=false){
  const result=spawnSync(process.execPath,['--experimental-transform-types',name],{
    env,windowsHide:true,encoding:'utf8',stdio:['ignore',capture?'pipe':'inherit','inherit']
  });
  if(result.error)throw result.error;
  assert.equal(result.status,0,name);
  return result.stdout;
}
function verifyImport(){
  const dir=mkdtempSync(join(tmpdir(),'tuki-import-'));
  const fixture=join(dir,'evento.json');
  env.MORE_PRICE_TEST_FIXTURES='1';
  env.MORE_PRICE_QA_FIXTURE=fixture;
  const keys=['ADMIN','OP','LECTOR'].map(role=>'MORE_PRICE_'+role+'_PASSWORD');
  for(const key of keys)env[key]=randomBytes(24).toString('base64url');
  let written=false;
  try{
    const seed=JSON.parse(execute('backend/seed-acceptance.mjs',true));
    writeFileSync(fixture,JSON.stringify(seed),{mode:0o600});
    written=true;
    execute('tests/verify-import-ui.mjs');
  }finally{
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
    if(name==='tests/verify-import-ui.mjs')verifyImport();
    else execute(name);
  }catch(error){
    console.error(error.message);
    failed.push(name);
  }
}
console.log(tests.length-failed.length,'de',tests.length,'pruebas aprobadas');
if(failed.length){console.error('Fallaron',failed);process.exitCode=1;}
