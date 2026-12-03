import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(process.cwd()+'/package.json');const {Client}=require('pg');
const target=new URL(process.env.MORE_PRICE_HTTP_DATABASE_URL);
assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'55439');assert.equal(target.pathname,'/more_price_test');
const db=new Client({connectionString:process.env.MORE_PRICE_HTTP_DATABASE_URL});await db.connect();
try{
 const role=(await db.query('SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows[0];
 assert.deepEqual(role,{rolsuper:false,rolcreatedb:false,rolcreaterole:false});
 for(const sql of ['DELETE FROM more_price.products WHERE false','UPDATE more_price.audit_log SET action=action WHERE false','DELETE FROM more_price.inventory_movements WHERE false','UPDATE more_price.sale_items SET quantity=quantity WHERE false']){
  await db.query('BEGIN');try{await assert.rejects(db.query(sql),{code:'42501'});}finally{await db.query('ROLLBACK');}
 }
 console.log('OK: rol limitado, borrado e historial protegidos');
}finally{await db.end();}
