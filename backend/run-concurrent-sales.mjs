import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createLocalPool } from './local-pool.mjs';
import { confirmCashSale } from './cash-sale.ts';

const label = 'mp-concurrent-' + process.pid;
const pool = createLocalPool({application_name: label, max: 5, options: '-c lock_timeout=20000'});
delete process.env.MORE_PRICE_TEST_PASSWORD;

async function prepareFixture(code) {
  const db = await pool.connect();
  try {
    assert.equal((await db.query('SELECT current_database() AS db')).rows[0].db, 'more_price_test');
    await db.query('BEGIN');
    const insertId = async (sql, args) => (await db.query(sql, args)).rows[0].id;
    const actor = await insertId('INSERT INTO more_price.users (email, display_name) VALUES ($1,$2) RETURNING id',
      [code.toLowerCase() + '@example.invalid', 'Operador ficticio']);
    const eventId = await insertId("INSERT INTO more_price.events (code,name,status,created_by) VALUES ($1,$1,'ACTIVE',$2) RETURNING id", [code, actor]);
    await db.query("INSERT INTO more_price.event_users (event_id,user_id,role) VALUES ($1,$2,'OPERATOR')", [eventId, actor]);
    const productId = await insertId('INSERT INTO more_price.products (sku,name) VALUES ($1,$1) RETURNING id', [code]);
    await db.query('INSERT INTO more_price.event_products (event_id,product_id,sale_price) VALUES ($1,$2,100)', [eventId, productId]);
    const accountId = await insertId("INSERT INTO more_price.accounts (event_id,name,type) VALUES ($1,'Caja de prueba','CASH') RETURNING id", [eventId]);
    await db.query('INSERT INTO more_price.financial_states (event_id,account_id) VALUES ($1,$2)', [eventId, accountId]);
    const opening = await insertId("INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key) VALUES ($1,$2,'OPENING_STOCK','CONFIRMED','opening') RETURNING id", [eventId, actor]);
    const movement = await insertId(`
      INSERT INTO more_price.inventory_movements
        (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
      VALUES ($1,$2,$3,$4,'OPENING_STOCK',10,0,10,1,now()) RETURNING id`, [opening, eventId, productId, actor]);
    await db.query('INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id) VALUES ($1,$2,10,1,$3)', [eventId, productId, movement]);
    await db.query('COMMIT');
    return { actor, eventId, productId, accountId };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function runCase(sameKey) {
  const code = 'MP-C-' + (sameKey ? 'S-' : 'D-') + Date.now().toString(36) + '-' + process.pid;
  const { actor, eventId, productId, accountId } = await prepareFixture(code);
  const request = (key, quantity, amount) => ({
    eventId, accountId, currency: 'UYU', idempotencyKey: key, amount,
    items: [{ productId, quantity }],
  });

  const gate = await pool.connect();
  let requests;
  let waiters = [];
  try {
    await gate.query('BEGIN');
    const gatePid = (await gate.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await gate.query('SELECT 1 FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2 FOR UPDATE', [eventId, productId]);
    requests = Promise.allSettled([
      confirmCashSale(pool, actor, request('sale-a', '2', '200')),
      confirmCashSale(pool, actor, sameKey ? request('sale-a', '2.000', '200.0000') : request('sale-b', '3', '300')),
    ]);
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      ({ rows: waiters } = await pool.query(`
        SELECT pid, pg_blocking_pids(pid) AS blockers FROM pg_stat_activity
        WHERE datname = current_database() AND application_name=$1 AND wait_event_type='Lock' ORDER BY pid`, [label]));
      if (waiters.length === 2) break;
      await delay(40);
    }
    assert.equal(waiters.length, 2, 'No se observaron dos solicitudes bloqueadas simultaneamente');
    assert(waiters.some(row => row.blockers.includes(gatePid)), 'Ninguna solicitud esperaba a la fila retenida');
  } finally {
    try {
      await gate.query('ROLLBACK');
    } finally {
      gate.release();
    }
    if (requests) await requests;
  }

  const outcomes = await requests;
  const sales = outcomes.map(outcome => {
    if (outcome.status === 'rejected') throw outcome.reason;
    return outcome.value;
  });
  if (sameKey) assert.deepEqual(sales[0], sales[1]);
  else assert.notEqual(sales[0].saleId, sales[1].saleId);
  const { rows: [totals] } = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM more_price.sales WHERE event_id=$1) AS sales,
      (SELECT count(*)::int FROM more_price.payments WHERE event_id=$1) AS payments,
      (SELECT count(*)::int FROM more_price.financial_movements WHERE event_id=$1) AS cash_movements,
      (SELECT count(*)::int FROM more_price.operations WHERE event_id=$1 AND type='SALE' AND octet_length(request_fingerprint)=32) AS fingerprints,
      (SELECT quantity::text FROM more_price.inventory_states WHERE event_id=$1 AND product_id=$2) AS stock,
      (SELECT balance::text FROM more_price.financial_states WHERE account_id=$3) AS cash`, [eventId, productId, accountId]);
  const { rows: history } = await pool.query(`
    SELECT m.id, m.previous_movement_id AS previous, m.sequence::int AS sequence,
           m.quantity_before::int AS before, m.quantity_after::int AS after,
           m.quantity_delta::int AS delta, s.last_movement_id AS last
    FROM more_price.inventory_movements m
    JOIN more_price.inventory_states s USING (event_id,product_id)
    WHERE m.event_id=$1 AND m.product_id=$2 ORDER BY m.sequence`, [eventId, productId]);
  const count = sameKey ? 1 : 2;
  assert.deepEqual(totals, { sales: count, payments: count, cash_movements: count,
    fingerprints: count, stock: sameKey ? '8.000' : '5.000', cash: sameKey ? '200.0000' : '500.0000' });
  assert.equal(history.length, count + 1);
  assert.deepEqual(history.map(row => row.delta).sort((a,b) => a-b), sameKey ? [-2,10] : [-3,-2,10]);
  for (const [index,row] of history.entries()) {
    assert.equal(row.sequence, index + 1);
    assert.equal(row.previous, history[index-1]?.id ?? null);
    assert.equal(row.before, history[index-1]?.after ?? 0);
  }
  assert.equal(history.at(-1).id, history.at(-1).last);
  console.log(JSON.stringify({ code, sameKey, waiters, saleIds:sales.map(sale => sale.saleId),
    ...totals, history: history.map(row => row.after) }));
}

try {
  await runCase(true);
  await runCase(false);
  console.log('OK: dos escenarios de concurrencia verificados en more_price_test');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
