import assert from 'node:assert/strict';
import { createLocalPool } from './local-pool.mjs';
import { confirmCashSale } from './cash-sale.ts';

const pool = createLocalPool();
delete process.env.MORE_PRICE_TEST_PASSWORD;
const code = 'MP-TEST-ALTA-01';
const key = 'integration-cash-sale-v1';

async function prepareFixture() {
  const client = await pool.connect();
  try {
    const { rows: [target] } = await client.query("SELECT current_database() AS name");
    assert.equal(target.name, 'more_price_test');
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [code]);
    await client.query(`
      DO $fixture$
      DECLARE
        actor_id uuid;
        evt_id uuid;
        prod_id uuid;
        cash_id uuid;
        opening_id uuid;
        move_id uuid;
      BEGIN
        IF EXISTS (SELECT 1 FROM more_price.events WHERE code = 'MP-TEST-ALTA-01') THEN
          RETURN;
        END IF;
        INSERT INTO more_price.users (email, display_name)
        VALUES ('alta-01@example.invalid', 'Operador ficticio del alta') RETURNING id INTO actor_id;
        INSERT INTO more_price.events (code, name, status, created_by)
        VALUES ('MP-TEST-ALTA-01', 'Prueba del servicio de venta', 'ACTIVE', actor_id) RETURNING id INTO evt_id;
        INSERT INTO more_price.event_users (event_id, user_id, role) VALUES (evt_id, actor_id, 'OPERATOR');
        INSERT INTO more_price.products (sku, name)
        VALUES ('MP-TEST-ALTA-01', 'Bebida ficticia') RETURNING id INTO prod_id;
        INSERT INTO more_price.event_products (event_id, product_id, sale_price) VALUES (evt_id, prod_id, 100);
        INSERT INTO more_price.accounts (event_id, name, type)
        VALUES (evt_id, 'Caja de prueba del alta', 'CASH') RETURNING id INTO cash_id;
        INSERT INTO more_price.financial_states (account_id, event_id) VALUES (cash_id, evt_id);
        INSERT INTO more_price.operations (event_id, user_id, type, status, idempotency_key, reason)
        VALUES (evt_id, actor_id, 'OPENING_STOCK', 'CONFIRMED', 'opening', 'Carga inicial ficticia')
        RETURNING id INTO opening_id;
        INSERT INTO more_price.inventory_movements
          (operation_id, event_id, product_id, user_id, type, quantity_delta,
           quantity_before, quantity_after, sequence, effective_at)
        VALUES (opening_id, evt_id, prod_id, actor_id, 'OPENING_STOCK', 10, 0, 10, 1, now())
        RETURNING id INTO move_id;
        INSERT INTO more_price.inventory_states (event_id, product_id, quantity, version, last_movement_id)
        VALUES (evt_id, prod_id, 10, 1, move_id);
      END;
      $fixture$;`);
    const { rows } = await client.query(`
      SELECT e.id AS event_id, e.created_by AS actor_id, p.id AS product_id, a.id AS account_id
      FROM more_price.events e JOIN more_price.event_products ep ON ep.event_id = e.id
      JOIN more_price.products p ON p.id = ep.product_id
      JOIN more_price.accounts a ON a.event_id = e.id
      WHERE e.code = $1 AND p.sku = $1 AND a.name = 'Caja de prueba del alta'`, [code]);
    assert.equal(rows.length, 1);
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

try {
  const fixture = await prepareFixture();
  const request = {
    eventId: fixture.event_id, accountId: fixture.account_id, currency: 'UYU', amount: '200',
    idempotencyKey: key, items: [{ productId: fixture.product_id, quantity: '2' }],
  };
  const sale = await confirmCashSale(pool, fixture.actor_id, request);
  const retry = await confirmCashSale(pool, fixture.actor_id, {
    ...request, amount: '200.0000', items: [{ productId: fixture.product_id, quantity: '2.000' }],
  });
  assert.deepEqual(retry, sale);
  await assert.rejects(confirmCashSale(pool, fixture.actor_id, {
    ...request, items: [{ productId: fixture.product_id, quantity: '3' }], amount: '300',
  }), { status: 409 });

  const { rows: [result] } = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM more_price.sales WHERE event_id = $1) AS sales,
      (SELECT count(*)::int FROM more_price.payments WHERE event_id = $1) AS payments,
      (SELECT count(*)::int FROM more_price.inventory_movements WHERE operation_id = $2) AS stock_movements,
      (SELECT count(*)::int FROM more_price.financial_movements WHERE operation_id = $2) AS cash_movements,
      (SELECT quantity::text FROM more_price.inventory_states WHERE event_id = $1 AND product_id = $3) AS stock,
      (SELECT balance::text FROM more_price.financial_states WHERE account_id = $4) AS balance,
      (SELECT octet_length(request_fingerprint) FROM more_price.operations WHERE id = $2) AS fingerprint_bytes`,
    [fixture.event_id, sale.operationId, fixture.product_id, fixture.account_id]);
  assert.deepEqual(result, { sales: 1, payments: 1, stock_movements: 1, cash_movements: 1,
    stock: '8.000', balance: '200.0000', fingerprint_bytes: 32 });
  console.log(JSON.stringify({ case: code, ...sale, ...result, retry: 'same sale', changedRequest: 409 }, null, 2));
  console.log('OK: alta, reintento equivalente y conflicto 409 verificados en more_price_test');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
