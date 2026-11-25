import assert from 'node:assert/strict';
import { createLocalPool } from './local-pool.mjs';
import { hashUserPassword } from './auth-http.ts';

// Crea en more_price_test un evento de demostración con datos ficticios. Es una escritura: ejecutarla solo con autorización.
const password = process.env.MORE_PRICE_DEMO_PASSWORD;
if (!password || [...password].length < 15) throw new Error('Definí MORE_PRICE_DEMO_PASSWORD con al menos 15 caracteres');
const pool = createLocalPool();
const catalog = [['Gin tonic', 280, 24], ['Fernet con cola', 250, 18], ['Aperol spritz', 320, 16],
  ['Cerveza rubia', 190, 40], ['Limonada', 150, 30], ['Agua mineral', 100, 44]];
const { salt, hash } = await hashUserPassword(password);
const adminPassword = process.env.MORE_PRICE_DEMO_EVENT_ADMIN_PASSWORD;
const adminCredential = adminPassword ? await hashUserPassword(adminPassword) : null;
delete process.env.MORE_PRICE_DEMO_PASSWORD;
delete process.env.MORE_PRICE_DEMO_EVENT_ADMIN_PASSWORD;
delete process.env.MORE_PRICE_TEST_PASSWORD;
let db;
let seeded;
try {
  db = await pool.connect();
  assert.equal((await db.query('SELECT current_database() AS db')).rows[0].db, 'more_price_test');
  await db.query('BEGIN');
  const one = async (sql, args) => (await db.query(sql, args)).rows[0].id;
  const code = 'MP-DEMO-' + Date.now().toString(36).toUpperCase();
  const email = code.toLowerCase() + '@example.invalid';
  const actor = await one('INSERT INTO more_price.users (email,display_name) VALUES ($1,$2) RETURNING id', [email, 'Operador demo']);
  const eventId = await one("INSERT INTO more_price.events (code,name,status,created_by,starts_at) VALUES ($1,'Noche en la Rambla','ACTIVE',$2,now()) RETURNING id", [code, actor]);
  await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'OPERATOR')", [eventId, actor]);
  let adminEmail;
  if (adminCredential) {
    adminEmail = code.toLowerCase() + '-admin@example.invalid';
    const admin = await one('INSERT INTO more_price.users (email,display_name) VALUES ($1,$2) RETURNING id',
      [adminEmail, 'Administración del evento demo']);
    await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)',
      [admin, adminCredential.salt, adminCredential.hash]);
    await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'ADMIN')", [eventId, admin]);
    await db.query(`INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata)
      VALUES ($1,$2,'SEED_EVENT_USER_ROLE','USER',$2,jsonb_build_object('after','ADMIN'::text))`, [eventId, admin]);
  }
  const accountId = await one("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja principal','CASH') RETURNING id", [eventId]);
  await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)', [eventId, accountId]);
  const opening = await one("INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,reason) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening','Carga inicial de demostración') RETURNING id", [eventId, actor]);
  for (const [i, [name, price, stock]] of catalog.entries()) {
    const productId = await one('INSERT INTO more_price.products (sku,name) VALUES ($1,$2) RETURNING id', [code + '-' + (i + 1), name]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,$3)', [eventId, productId, price]);
    const movement = await one(`INSERT INTO more_price.inventory_movements
      (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at,reason)
      VALUES ($1,$2,$3,$4,'OPENING_STOCK',$5,0,$5,1,now(),'Carga inicial de demostración') RETURNING id`, [opening, eventId, productId, actor, stock]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,$3,1,$4)', [eventId, productId, stock, movement]);
  }
  await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)', [actor,salt,hash]);
  await db.query('COMMIT');
  seeded = { actor, eventId, email, adminEmail };
} catch (error) {
  if (db) await db.query('ROLLBACK');
  throw error;
} finally {
  db?.release();
  await pool.end();
}
console.log('Evento de demostración creado.');
console.log('Correo:', seeded.email);
if (seeded.adminEmail) console.log('Administrador del evento:', seeded.adminEmail);
console.log('Abrir:', (process.env.MORE_PRICE_ORIGIN ?? 'https://<origen>') + '/app?evento=' + seeded.eventId);
