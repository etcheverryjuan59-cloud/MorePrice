import { randomUUID } from 'node:crypto';
import { applicationPool } from './runtime.mjs';
import { hashUserPassword } from './auth-http.ts';

if (process.env.MORE_PRICE_TEST_FIXTURES !== '1') throw new Error('Habilitá los datos ficticios en el entorno de prueba');
const pool = applicationPool();
const db = await pool.connect();
try {
  const database = (await db.query('select current_database() as name')).rows[0].name;
  if (database !== (process.env.MORE_PRICE_FIXTURE_DATABASE || 'more_price_test')) throw new Error('Nombre de base de prueba inesperado');
  const tag = randomUUID().slice(0,8);
  await db.query('BEGIN');
  const insert = async (sql,args) => (await db.query(sql + ' RETURNING id',args)).rows[0].id;
  const users = {};
  for (const [key,name] of [['admin','Organización'],['op','Barra principal'],['lector','Consulta del evento']]) {
    const email = key + '-' + tag + '@example.invalid';
    const {salt,hash} = await hashUserPassword(process.env['MORE_PRICE_' + key.toUpperCase() + '_PASSWORD']);
    const id = await insert('INSERT INTO more_price.users(email,display_name) VALUES($1,$2)',[email,name]);
    await db.query('INSERT INTO more_price.user_credentials(user_id,password_salt,password_hash) VALUES($1,$2,$3)',[id,salt,hash]);
    users[key] = {email,id};
  }
  const actor = users.admin.id;
  await db.query('INSERT INTO more_price.platform_admins(user_id) VALUES($1)',[actor]);
  const eventId = await insert("INSERT INTO more_price.events(code,name,status,starts_at,created_by) VALUES($1,'Noche en la Rambla','ACTIVE',now(),$2)",['MP-'+tag,actor]);
  await db.query("INSERT INTO more_price.event_users(event_id,user_id,role) VALUES($1,$2,'ADMIN')",[eventId,actor]);
  await db.query("INSERT INTO more_price.audit_log(event_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'DEMO_SETUP','EVENT',$1)",[eventId,actor]);
  const cash = await insert("INSERT INTO more_price.accounts(event_id,name,type) VALUES($1,'Caja de barra','CASH')",[eventId]);
  await db.query('INSERT INTO more_price.financial_states(event_id,account_id) VALUES($1,$2)',[eventId,cash]);
  const opening = await insert("INSERT INTO more_price.operations(event_id,user_id,type,status,idempotency_key,reason) VALUES($1,$2,'OPENING_STOCK','CONFIRMED','apertura','Carga inicial de barra')",[eventId,actor]);
  for (const [name,price,qty] of [['Agua mineral',100,10],['Cerveza rubia',190,24],['Fernet con cola',250,18],['Gin tonic',280,12],['Aperol spritz',320,4],['Limonada',150,16]]) {
    const product = await insert('INSERT INTO more_price.products(name) VALUES($1)',[name]);
    await db.query('INSERT INTO more_price.event_products(event_id,product_id,sale_price) VALUES($1,$2,$3)',[eventId,product,price]);
    const move = await insert("INSERT INTO more_price.inventory_movements(operation_id,event_id,user_id,product_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at) VALUES($1,$2,$3,$4,'OPENING_STOCK',$5,0,$5,1,now())",[opening,eventId,actor,product,qty]);
    await db.query('INSERT INTO more_price.inventory_states(event_id,product_id,quantity,version,last_movement_id) VALUES($1,$2,$3,1,$4)',[eventId,product,qty,move]);
  }
  await db.query('COMMIT');
  console.log(JSON.stringify({eventId,users}));
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally { db.release(); await pool.end(); }

