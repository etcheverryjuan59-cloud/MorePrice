// Simulación aditiva y repetible para el evento de pruebas. Nunca ejecutar en producción.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {confirmCashSale} from './cash-sale.ts';
import '../public/tuki/drinks.js';

const {products,suppliers,customers}=globalThis.TukiBebidas;
const code='TUKI-BEBIDAS-V1';
const preview=process.argv.includes('--preview');
const apply=process.argv.includes('--apply');
const url=new URL(preview?process.env.DATABASE_URL_UNPOOLED:process.env.DATABASE_URL);
if(preview){
  assert.equal(process.env.VERCEL_ENV,'preview');
  assert.equal(url.hostname,process.env.TUKI_TEST_HOST);
  assert(url.hostname.endsWith('.neon.tech') && url.pathname==='/neondb');
  assert.match(process.env.TUKI_PREVIOUS_TEST_EVENT,/^[0-9a-f-]{36}$/);
}else{
  assert(!process.env.VERCEL && !process.env.VERCEL_ENV);
  assert.equal(url.host,'127.0.0.1:55439');
  assert.equal(url.pathname,'/more_price_test');
}
assert.equal(url.searchParams.has('host'),false);
assert.equal(new Set(products.map(p=>p.sku)).size,products.length);
assert(products.every(p=>p.price>p.cost && p.cost>0 && p.stock>0 && suppliers.some(s=>s.id===p.supplierId)));
const pool=new pg.Pool({connectionString:url.href,max:2,connectionTimeoutMillis:20000});
const db=await pool.connect();
const query=async (text,values)=>(await db.query(text,values)).rows;
const create=async (sql,values)=>(await query(sql+' RETURNING id',values))[0].id;
let opened=false;
try{
  const [target]=await query('SELECT current_database() AS name,inet_server_port() AS port');
  assert.equal(target.name,url.pathname.slice(1));
  if(!preview)assert.equal(target.port,55439);
  await query('BEGIN');
  opened=true;
  await query("SET LOCAL lock_timeout='5s'");
  await query('SELECT pg_advisory_xact_lock(hashtext($1))',[code]);
  let admin;
  if(preview){
    const [parent]=await query(`SELECT e.created_by FROM more_price.events e
      JOIN more_price.event_users eu ON e.id=eu.event_id AND eu.user_id=e.created_by AND eu.role='ADMIN'
      WHERE e.id=$1 AND e.name='Tuki · Prueba móvil' AND e.code LIKE 'TUKI-%'`,[process.env.TUKI_PREVIOUS_TEST_EVENT]);
    assert(parent,'Se necesita el evento de prueba de origen en Preview');
    admin=parent.created_by;
  }
  const [prior]=await query('SELECT id,description FROM more_price.events WHERE code=$1',[code]);
  const marker='Escenario ficticio de Tuki · Bebidas v1';
  if(prior)assert.equal(prior.description,marker);
  if(!apply){
    const [check]=await query('SELECT count(*)::int AS n FROM more_price.products WHERE sku=ANY($1::text[])',[products.map(p=>p.sku)]);
    console.log(JSON.stringify({preview,existing:!!prior,matchedSKUs:check.n,products:products.length,customers:customers.length,suppliers:suppliers.length}));
    await query('ROLLBACK');opened=false;
  }else{
    let eventId=prior?.id;
    if(!eventId){
      if(!admin)admin=await create('INSERT INTO more_price.users(email,display_name) VALUES($1,$2)',['lab-'+randomUUID()+'@example.invalid','Organización de prueba']);
      eventId=await create(`INSERT INTO more_price.events(code,name,description,status,starts_at,created_by)
        VALUES($1,'Tuki · Barra de prueba',$2,'ACTIVE',now(),$3)`,[code,marker,admin]);
      const operator=await create(`INSERT INTO more_price.users(email,display_name) VALUES($1,'Barra central')`,['tuki-preview-'+eventId+'@example.invalid']);
      await query(`INSERT INTO more_price.event_users(event_id,user_id,role) VALUES($1,$2,'ADMIN'),($1,$3,'OPERATOR')`,[eventId,admin,operator]);
      const account=await create("INSERT INTO more_price.accounts(event_id,name,type) VALUES($1,'Caja de barra','CASH')",[eventId]);
      await query('INSERT INTO more_price.financial_states(event_id,account_id) VALUES($1,$2)',[eventId,account]);
      const scope='Tuki bebidas '+eventId;
      await query(`INSERT INTO more_price.customers(document_type,document,name,email,address,notes)
        SELECT 'OTRO',id,name,email,city,$2 FROM jsonb_to_recordset($1::jsonb) AS c(id text,name text,email text,city text)`,
        [JSON.stringify(customers),scope]);
      await query(`INSERT INTO more_price.suppliers(name,legal_name,contact_name,email,address,notes)
        SELECT name,name,contact,email,city,$2 FROM jsonb_to_recordset($1::jsonb) AS v(name text,contact text,email text,city text)`,
        [JSON.stringify(suppliers),scope]);
      const batch=JSON.stringify(products);
      await query(`INSERT INTO more_price.products(sku,name,description,tax_rate)
        SELECT sku,name,category||' · '||brand||' · Prueba Tuki',22
        FROM jsonb_to_recordset($1::jsonb) AS p(sku text,name text,category text,brand text)`,[batch]);
      await query(`INSERT INTO more_price.event_products(event_id,product_id,sale_price)
        SELECT $2,p.id,b.price FROM jsonb_to_recordset($1::jsonb) AS b(sku text,price numeric)
        JOIN more_price.products p ON p.sku=b.sku`,[batch,eventId]);
      const operation=await create(`INSERT INTO more_price.operations(event_id,user_id,type,status,idempotency_key,reason)
        VALUES($1,$2,'OPENING_STOCK','CONFIRMED','bebidas-v1-apertura','Importación simulada de bebidas')`,[eventId,admin]);
      await query(`INSERT INTO more_price.inventory_movements
        (operation_id,event_id,user_id,product_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
        SELECT $2,$3,$4,p.id,'OPENING_STOCK',b.stock,0,b.stock,1,now()
        FROM jsonb_to_recordset($1::jsonb) AS b(sku text,stock numeric)
        JOIN more_price.products p ON p.sku=b.sku`,[batch,operation,eventId,admin]);
      await query(`INSERT INTO more_price.inventory_states(event_id,product_id,quantity,version,last_movement_id)
        SELECT event_id,product_id,quantity_after,1,id FROM more_price.inventory_movements WHERE operation_id=$1`,[operation]);
      await query(`INSERT INTO more_price.audit_log(event_id,actor_user_id,action,entity_type,entity_id,metadata)
        VALUES($1,$2,'DEMO_SETUP','EVENT',$1,$3::jsonb)`,[eventId,admin,JSON.stringify({code,products:products.length,suppliers:suppliers.length,customers:customers.length})]);
    }
    const [actor]=await query(`SELECT eu.user_id,a.id AS account FROM more_price.event_users eu
      JOIN more_price.users u ON u.id=eu.user_id JOIN more_price.accounts a ON a.event_id=eu.event_id AND a.type='CASH'
      WHERE eu.event_id=$1 AND eu.role='OPERATOR' AND u.email=$2`,[eventId,'tuki-preview-'+eventId+'@example.invalid']);
    assert(actor);
    const rows=await query(`SELECT p.id,p.sku FROM more_price.products p JOIN more_price.event_products ep ON ep.product_id=p.id WHERE ep.event_id=$1`,[eventId]);
    const ids=new Map(rows.map(p=>[p.sku,p.id]));
    assert(products.every(p=>ids.has(p.sku)),'El evento de prueba contiene otro catálogo');
    await query('COMMIT');opened=false;
    // Cada cobro pasa por el mismo servicio transaccional que usa el POS.
    const samples=[
      [['FAN-600',1],['SPR-600',1]], [['VITS-600',2],['PIL-473',1]], [['COR-330',2],['ASP-450',1]],
      [['SCT-500',1],['FCO-450',2]], [['CCO-600',2],['CCZ-600',1],['PIL-473',2],['GIN-450',1]]
    ];
    for(const [i,lines] of samples.entries()){
      const items=lines.map(([sku,n])=>({productId:ids.get('TB-'+sku),quantity:String(n)}));
      const amount=lines.reduce((sum,[sku,n])=>sum+products.find(p=>p.sku==='TB-'+sku).price*n,0);
      await confirmCashSale(pool,actor.user_id,{eventId,accountId:actor.account,idempotencyKey:'bebidas-v1-venta-'+i,
        items,currency:'UYU',amount:String(amount),testCustomer:customers[i].id});
    }
    const [totals]=await query(`SELECT (SELECT count(*)::int FROM more_price.inventory_states WHERE event_id=$1) AS products,
      (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1 AND status='CONFIRMED') AS sales,
      (SELECT balance FROM more_price.financial_states WHERE account_id=$2) AS cash,
      (SELECT count(*)::int FROM more_price.customers WHERE notes=$3) AS customers,
      (SELECT count(*)::int FROM more_price.suppliers WHERE notes=$3) AS suppliers`,[eventId,actor.account,'Tuki bebidas '+eventId]);
    console.log(JSON.stringify({eventId,preview,created:!prior,...totals}));
  }
}finally{
  if(opened)await db.query('ROLLBACK').catch(()=>{});
  db.release();await pool.end();
}
