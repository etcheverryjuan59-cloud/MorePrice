import { createHash } from 'node:crypto';
import { assertCashShift, lockCashRequest } from './cash-shifts.ts';

export interface DatabaseClient {
  query(sql: string, parameters?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  release(error?: Error): void;
}

export interface DatabasePool {
  connect(): Promise<DatabaseClient>;
}

export interface CashSale {
  shiftId?: string;
  testCustomer?: string;
  eventId: string;
  idempotencyKey: string;
  items: { productId: string; quantity: string }[];
  accountId: string;
  amount: string;
  currency: string;
}

export class SaleError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function uuid(value: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    throw new SaleError(400, 'Identificador inválido');
  }
  return value.toLowerCase();
}

export function units(value: string, scale: number): bigint {
  if (typeof value !== 'string' || !new RegExp('^\\d{1,18}(?:\\.\\d{1,' + scale + '})?$').test(value)) {
    throw new SaleError(400, 'Decimal inválido');
  }
  const [whole, fraction = ''] = value.split('.');
  const result = BigInt(whole + fraction.padEnd(scale, '0'));
  if (result >= 10n ** 18n) throw new SaleError(400, 'Decimal fuera de rango');
  return result;
}

export function decimal(value: bigint, scale: number): string {
  const digits = value.toString().padStart(scale + 1, '0');
  return digits.slice(0, -scale) + '.' + digits.slice(-scale);
}

export async function confirmCashSale(pool: DatabasePool, actorId: string, request: CashSale) {
  const event = uuid(request.eventId);
  const actor = uuid(actorId);
  const account = uuid(request.accountId);
  const shiftId = request.shiftId===undefined ? undefined : uuid(request.shiftId);
  const key = request.idempotencyKey;
  const testCustomer = request.testCustomer;
  if (testCustomer !== undefined && (typeof testCustomer !== 'string' || !/^TB-CLI-[0-9]{3}$/.test(testCustomer))) {
    throw new SaleError(400, 'Cliente de prueba inválido');
  }
  const currency = request.currency;
  const amount = units(request.amount, 4);
  if (typeof key !== 'string' || !key.trim() || key.includes('\0') || [...key].length > 150 ||
      typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) || amount === 0n ||
      !Array.isArray(request.items) || request.items.length === 0) {
    throw new SaleError(400, 'Solicitud de venta inválida');
  }

  const quantities = new Map<string, bigint>();
  for (const item of request.items) {
    const id = uuid(item.productId);
    const quantity = units(item.quantity, 3);
    if (quantity === 0n) throw new SaleError(400, 'La cantidad debe ser positiva');
    quantities.set(id, (quantities.get(id) ?? 0n) + quantity);
  }
  const items = [...quantities.keys()].sort().map((id) => ({
    id,
    quantity: units(decimal(quantities.get(id)!, 3), 3),
  }));
  const fingerprint = createHash('sha256').update(JSON.stringify([
    'cash-sale-v1', event, actor, account, currency, decimal(amount, 4),
    items.map(({ id, quantity }) => [id, decimal(quantity, 3)]),
    ...(testCustomer ? [testCustomer] : []),
    ...(shiftId ? [{shiftId}] : []),
  ])).digest();

  const client = await pool.connect();
  const query = (sql: string, parameters?: unknown[]) => client.query(sql, parameters);
  let releaseError: Error | undefined;
  try {
    await query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const permission = await query(`
      SELECT e.status,eu.role FROM more_price.event_users eu
      JOIN more_price.users u ON u.id = eu.user_id
      JOIN more_price.events e ON e.id = eu.event_id
      WHERE eu.event_id = $1 AND eu.user_id = $2
        AND eu.role IN ('ADMIN', 'OPERATOR') AND u.status = 'ACTIVE'
      FOR SHARE OF eu, u, e`, [event, actor]);
    if (!permission.rows.length) throw new SaleError(403, 'Usuario sin permiso de venta');
    if (process.env.VERCEL_ENV === 'production' && permission.rows[0].role === 'OPERATOR'
        && (event !== process.env.TUKI_SHIFT_EVENT || testCustomer)) {
      throw new SaleError(403, 'Venta no habilitada para este acceso');
    }
    await lockCashRequest(client, event, key);
    // Los contactos del catálogo de simulación se identifican solo dentro de su evento.
    if (testCustomer) {
      const allowed = await query(`
        SELECT c.id FROM more_price.customers c
        JOIN more_price.events e ON c.notes='Tuki bebidas ' || e.id::text
        WHERE e.id=$1 AND e.code='TUKI-BEBIDAS-V1' AND c.document_type='OTRO'
          AND c.document=$2 AND c.status='ACTIVE' FOR SHARE OF c`, [event,testCustomer]);
      if (!allowed.rows.length) throw new SaleError(409,'El cliente de prueba no pertenece a este evento');
    }

    const reserved = await query(`
      INSERT INTO more_price.operations (event_id, user_id, type, idempotency_key, request_fingerprint, reason, notes)
      VALUES ($1, $2, 'SALE', $3, $4, 'Venta en efectivo', $5)
      ON CONFLICT (event_id, idempotency_key) DO NOTHING RETURNING id`, [event, actor, key, fingerprint, testCustomer ?? null]);
    if (!reserved.rows.length) {
      const { rows } = await query(`
        SELECT o.id AS operation_id, s.id AS sale_id, p.id AS payment_id,
               s.total::text AS total, s.currency
        FROM more_price.operations o
        JOIN more_price.sales s ON s.operation_id = o.id AND s.status = 'CONFIRMED'
        JOIN more_price.payments p ON p.sale_id = s.id AND p.operation_id = o.id AND p.method = 'CASH'
        WHERE o.event_id = $1 AND o.idempotency_key = $2 AND o.user_id = $3
          AND o.request_fingerprint = $4 AND o.type = 'SALE' AND o.status = 'CONFIRMED'`,
        [event, key, actor, fingerprint]);
      if (rows.length !== 1) throw new SaleError(409, 'La clave ya está asociada a otra solicitud o no se puede reproducir');
      const row = rows[0];
      await query('COMMIT');
      return { operationId: String(row.operation_id), saleId: String(row.sale_id),
        paymentId: String(row.payment_id), total: String(row.total), currency: String(row.currency) };
    }

    const operationId = String(reserved.rows[0].id);
    if (permission.rows[0].status === 'CLOSED' || permission.rows[0].status === 'CANCELLED') {
      throw new SaleError(409, 'Este evento ya no admite ventas');
    }
    const lines = [];
    let total = 0n;
    for (const item of items) {
      const { rows: [stock] } = await query(`
        SELECT s.quantity, s.version, s.last_movement_id, ep.sale_price, ep.currency
        FROM more_price.inventory_states s
        JOIN more_price.event_products ep USING (event_id, product_id)
        JOIN more_price.products p ON p.id = s.product_id
        WHERE s.event_id = $1 AND s.product_id = $2
          AND ep.status = 'ACTIVE' AND p.status = 'ACTIVE'
        FOR UPDATE OF s FOR SHARE OF ep, p`, [event, item.id]);
      if (!stock || stock.currency !== currency) throw new SaleError(409, 'Producto sin estado o moneda compatible');
      if (String(stock.quantity).startsWith('-') || item.quantity > units(String(stock.quantity), 3)) {
        throw new SaleError(409, 'Stock insuficiente para esta venta en efectivo');
      }
      const before = units(String(stock.quantity), 3);
      const price = units(String(stock.sale_price), 4);
      const lineTotal = (item.quantity * price + 500n) / 1000n;
      total += lineTotal;
      lines.push({ ...item, stock, before, price, lineTotal });
    }
    if (total !== amount) throw new SaleError(409, 'El efectivo no coincide con el total vigente');

    const { rows: [cash] } = await query(`
      SELECT s.balance, s.version, s.last_movement_id
      FROM more_price.financial_states s JOIN more_price.accounts a ON a.id = s.account_id
      WHERE s.event_id = $1 AND a.id = $2 AND a.type = 'CASH'
        AND a.status = 'ACTIVE' AND a.currency = $3
      FOR UPDATE OF s FOR SHARE OF a`, [event, account, currency]);
    if (!cash) throw new SaleError(409, 'Caja sin estado o moneda compatible');
    await assertCashShift(client,event,account,actor,shiftId);

    const totalText = decimal(total, 4);
    const { rows: [sale] } = await query(`
      INSERT INTO more_price.sales (operation_id, event_id, user_id, subtotal, total, currency)
      VALUES ($1, $2, $3, $4, $4, $5) RETURNING id`, [operationId, event, actor, totalText, currency]);
    for (const line of lines) {
      await query(`
        INSERT INTO more_price.sale_items (sale_id, event_id, product_id, quantity, unit_price, line_total)
        VALUES ($1, $2, $3, $4, $5, $6)`,
        [sale.id, event, line.id, decimal(line.quantity, 3), decimal(line.price, 4), decimal(line.lineTotal, 4)]);
      const after = decimal(line.before - line.quantity, 3);
      const { rows: [movement] } = await query(`
        INSERT INTO more_price.inventory_movements
          (operation_id, event_id, product_id, user_id, type, quantity_delta, quantity_before,
           quantity_after, sequence, previous_movement_id, effective_at)
        VALUES ($1, $2, $3, $4, 'SALE', -$5::numeric, $6, $7, $8::bigint + 1, $9, now()) RETURNING id`,
        [operationId, event, line.id, actor, decimal(line.quantity, 3), String(line.stock.quantity),
          after, line.stock.version, line.stock.last_movement_id]);
      await query(`
        UPDATE more_price.inventory_states SET quantity = $3, version = version + 1, last_movement_id = $4
        WHERE event_id = $1 AND product_id = $2`, [event, line.id, after, movement.id]);
    }

    const { rows: [payment] } = await query(`
      INSERT INTO more_price.payments
        (operation_id, sale_id, event_id, account_id, method, amount, currency, status, confirmed_at)
      VALUES ($1, $2, $3, $4, 'CASH', $5, $6, 'CONFIRMED', now()) RETURNING id`,
      [operationId, sale.id, event, account, totalText, currency]);
    const { rows: [cashMovement] } = await query(`
      INSERT INTO more_price.financial_movements
        (operation_id, event_id, account_id, user_id, type, amount_delta, balance_before,
         balance_after, sequence, previous_movement_id, effective_at)
      VALUES ($1, $2, $3, $4, 'CASH_RECEIPT', $5::numeric, $6::numeric,
              $6::numeric + $5::numeric, $7::bigint + 1, $8, now()) RETURNING id, balance_after`,
      [operationId, event, account, actor, totalText, cash.balance, cash.version, cash.last_movement_id]);
    await query(`
      UPDATE more_price.financial_states SET balance = $2, version = version + 1, last_movement_id = $3
      WHERE account_id = $1`, [account, cashMovement.balance_after, cashMovement.id]);
    await query("UPDATE more_price.sales SET status = 'CONFIRMED', confirmed_at = now() WHERE id = $1", [sale.id]);
    await query("UPDATE more_price.operations SET status = 'CONFIRMED' WHERE id = $1", [operationId]);
    await query('COMMIT');
    return { operationId, saleId: String(sale.id), paymentId: String(payment.id), total: totalText, currency };
  } catch (error) {
    try {
      await query('ROLLBACK');
    } catch {
      releaseError = new Error('No se pudo revertir la conexión de venta');
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
