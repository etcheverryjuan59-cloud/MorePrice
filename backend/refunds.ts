import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, units, decimal, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { assertCashShift, lockCashRequest } from './cash-shifts.ts';
import { readBody, reply } from './http-json.ts';

function parseRefund(body: Record<string, unknown>) {
  const {kind, shiftId, accountId, reason, items, amount, previousCount} = body;
  if (kind !== 'RETURN' && kind !== 'VOID') throw new SaleError(400, 'Tipo de corrección inválido');
  if (typeof shiftId !== 'string' || typeof accountId !== 'string' || typeof amount !== 'string') {
    throw new SaleError(400, 'Indicá el turno, la caja y el importe a reintegrar');
  }
  if (typeof previousCount !== 'number' || !Number.isSafeInteger(previousCount) || previousCount < 0) {
    throw new SaleError(400, 'Falta la referencia de correcciones anteriores');
  }
  const text = typeof reason === 'string' ? reason.trim().normalize('NFC') : '';
  if (!text || [...text].length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\p{Cs}]/u.test(text)) {
    throw new SaleError(400, 'Indicá un motivo de hasta 500 caracteres');
  }
  if (!Array.isArray(items) || !items.length) throw new SaleError(400, 'Elegí al menos un producto');
  const seen = new Set<string>();
  const lines = items.map(item => {
    if (!item || typeof item.productId !== 'string' || typeof item.quantity !== 'string' ||
        typeof item.restock !== 'boolean' || (kind === 'VOID' && !item.restock)) {
      throw new SaleError(400, 'Revisá el artículo, su cantidad y el destino del stock');
    }
    const productId = uuid(item.productId);
    if (seen.has(productId)) throw new SaleError(400, 'Producto repetido');
    seen.add(productId);
    const qty = units(item.quantity, 3);
    if (!qty) throw new SaleError(400, 'La cantidad debe ser positiva');
    return {productId, quantity: decimal(qty, 3), restock: item.restock as boolean};
  }).sort((a, b) => a.productId.localeCompare(b.productId));
  return {
    kind, shiftId: uuid(shiftId), accountId: uuid(accountId), reason: text,
    items: lines, amount: decimal(units(amount, 4), 4), previousCount,
  } as const;
}

type Refund = ReturnType<typeof parseRefund>;

async function saleCorrection(db: DatabaseClient, event: string, saleId: string, data: Refund) {
  // Cada vendedor registra una sola línea por producto y un único cobro en efectivo.
  // El bloqueo de la venta serializa incluso dos correcciones con claves distintas.
  const {rows: sales} = await db.query(`
    SELECT s.operation_id,s.total FROM more_price.sales s
    JOIN more_price.operations o ON o.id=s.operation_id AND o.event_id=s.event_id
    JOIN more_price.payments p ON p.sale_id=s.id AND p.event_id=s.event_id AND p.status='CONFIRMED'
    WHERE s.event_id=$1 AND s.id=$2 AND s.status='CONFIRMED' AND s.currency='UYU' AND s.discount=0
      AND o.type='SALE' AND o.status='CONFIRMED' AND p.operation_id=o.id
      AND p.account_id=$3 AND p.method='CASH' AND p.currency=s.currency AND p.amount=s.total
      AND NOT EXISTS (SELECT 1 FROM more_price.payments p2 WHERE p2.sale_id=s.id
                      AND p2.status='CONFIRMED' AND p2.id<>p.id)
      AND EXISTS (SELECT 1 FROM more_price.financial_movements m WHERE m.operation_id=o.id
                  AND m.event_id=s.event_id AND m.account_id=p.account_id AND m.amount_delta=s.total)
    FOR UPDATE OF s`, [event, saleId, data.accountId]);
  if (sales.length !== 1) throw new SaleError(409, 'Revisá la venta y la caja que recibió el efectivo');
  const originalId = String(sales[0].operation_id);
  // Leer en una sentencia posterior para ver los reintegros de quien tuvo el bloqueo.
  const history = await db.query(`
    SELECT CASE WHEN type IN ('SALE_RETURN','SALE_VOID') AND notes IS JSON OBJECT
                THEN notes::jsonb END AS receipt
    FROM more_price.operations WHERE event_id=$1 AND reverses_operation_id=$2 AND status='CONFIRMED'`,
    [event, originalId]);
  if (history.rows.length !== data.previousCount) {
    throw new SaleError(409, 'La venta cambió. Actualizá para revisar el saldo pendiente');
  }
  const {rows: lines} = await db.query(`
    SELECT i.product_id,p.name,i.quantity,i.unit_price,i.line_total
    FROM more_price.sale_items i JOIN more_price.products p ON p.id=i.product_id
    WHERE i.event_id=$1 AND i.sale_id=$2`, [event, saleId]);
  const sold = new Map(lines.map(row => [String(row.product_id), {
    name: String(row.name), quantity: units(String(row.quantity), 3),
    price: units(String(row.unit_price), 4), amount: units(String(row.line_total), 4),
    corrected: 0n, refunded: 0n,
  }]));
  const incompatible = new SaleError(409, 'Revisá el historial de la venta antes de corregirla');
  if (sold.size !== lines.length || [...sold.values()].reduce((sum, l) => sum + l.amount, 0n) !==
      units(String(sales[0].total), 4)) throw incompatible;
  for (const row of history.rows) {
    const receipt = row.receipt as {saleId: string; items: {productId: string; quantity: string; amount: string}[]};
    if (!receipt || receipt.saleId !== saleId || !Array.isArray(receipt.items)) throw incompatible;
    for (const item of receipt.items) {
      const line = sold.get(item.productId);
      if (!line) throw incompatible;
      line.corrected += units(item.quantity, 3);
      line.refunded += units(item.amount, 4);
      if (line.corrected > line.quantity || line.refunded > line.amount) throw incompatible;
    }
  }
  let total = 0n;
  const items = data.items.map(item => {
    const line = sold.get(item.productId);
    if (!line) throw new SaleError(409, 'El artículo no pertenece a esta venta');
    line.corrected += units(item.quantity, 3);
    if (line.corrected > line.quantity) throw new SaleError(409, 'La cantidad supera el saldo disponible de la venta');
    // Redondear por línea acumulada. La última fracción recibe el residuo exacto.
    const accrued = line.corrected === line.quantity ? line.amount : (line.corrected * line.price + 500n) / 1000n;
    const delta = accrued - line.refunded;
    if (delta < 0n || accrued > line.amount) throw incompatible;
    total += delta;
    return {...item, name: line.name, price: decimal(line.price, 4), amount: decimal(delta, 4)};
  });
  const amount = decimal(total, 4);
  if (data.amount !== amount) throw new SaleError(409, 'El importe no coincide con la venta original');
  const full = [...sold.values()].every(l => l.corrected === l.quantity);
  return {saleId, originalId, kind: data.kind, shiftId: data.shiftId, accountId: data.accountId,
    reason: data.reason, amount, full, items};
}

async function recordRefund(
  pool: DatabasePool, event: string, actor: string, saleId: string, key: string, data: Refund,
) {
  const type = data.kind === 'VOID' ? 'SALE_VOID' : 'SALE_RETURN';
  const trial = process.env.VERCEL_ENV === 'preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT === event;
  const fingerprint = createHash('sha256').update(JSON.stringify(['refund-v1', event, actor, saleId, data])).digest();
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const {rows: [permission]} = await db.query(`
      SELECT e.status FROM more_price.event_users eu
      JOIN more_price.users u ON u.id=eu.user_id JOIN more_price.events e ON e.id=eu.event_id
      WHERE eu.event_id=$1 AND eu.user_id=$2 AND e.code='TUKI-BEBIDAS-V1' AND u.status='ACTIVE'
        AND (eu.role='ADMIN' OR ($3::boolean AND eu.role='OPERATOR'))
      FOR SHARE OF eu,u,e`, [event, actor, trial]);
    if (!permission) throw new SaleError(403, 'No tenés permiso para corregir ventas');
    await lockCashRequest(db, event, key);
    // Si la respuesta se perdió se puede recuperar el recibo aun con el turno cerrado.
    const {rows: [prior]} = await db.query(`
      SELECT id,CASE WHEN user_id=$3 AND request_fingerprint=$4 AND type=$5 AND status='CONFIRMED'
                     THEN notes::jsonb END AS details
      FROM more_price.operations WHERE event_id=$1 AND idempotency_key=$2`,
      [event, key, actor, fingerprint, type]);
    if (prior) {
      if (!prior.details) throw new SaleError(409, 'La clave ya está asociada a otra operación');
      await db.query('COMMIT');
      return {operationId: prior.id, ...prior.details as object};
    }
    if (permission.status !== 'ACTIVE') throw new SaleError(409, 'El evento no está activo');
    const receipt = await saleCorrection(db, event, saleId, data);
    const restocked = receipt.items.filter(i => i.restock);
    const ids = restocked.map(i => i.productId);
    const qty = restocked.map(i => i.quantity);
    // Mismo orden que en las ventas y compras. La mercadería no apta solo queda
    // documentada en el comprobante y la auditoría, no ingresa al stock vendible.
    if (ids.length) {
      const stocks = await db.query(`
        SELECT s.product_id FROM more_price.inventory_states s
        JOIN unnest($2::uuid[],$3::numeric[]) i(id,qty) ON i.id=s.product_id
        WHERE s.event_id=$1 AND s.quantity+i.qty < 1000000000000000 AND s.version<9223372036854775807
        ORDER BY s.product_id FOR UPDATE OF s`, [event, ids, qty]);
      if (stocks.rows.length !== ids.length) throw new SaleError(409, 'No se puede reincorporar la cantidad al inventario');
    }
    const {rows: [cash]} = await db.query(`
      SELECT s.balance FROM more_price.financial_states s
      JOIN more_price.accounts a ON a.id=s.account_id AND a.event_id=s.event_id
      WHERE s.event_id=$1 AND a.id=$2 AND a.type='CASH' AND a.currency='UYU' AND a.status='ACTIVE'
      FOR UPDATE OF s FOR SHARE OF a`, [event, data.accountId]);
    if (!cash) throw new SaleError(409, 'La caja no está disponible');
    await assertCashShift(db, event, data.accountId, actor, data.shiftId);
    const amount = units(receipt.amount, 4);
    if (units(String(cash.balance), 4) < amount) throw new SaleError(409, 'Efectivo insuficiente para el reintegro');

    const reason = (data.kind === 'VOID' ? 'Anulación' : 'Devolución') + ' de venta · ' + data.reason;
    const details = JSON.stringify(receipt);
    const {rows: [operation]} = await db.query(`
      INSERT INTO more_price.operations
        (event_id,user_id,type,status,idempotency_key,request_fingerprint,reason,notes,reverses_operation_id,effective_at)
      VALUES ($1,$2,$3,'CONFIRMED',$4,$5,$6,$7,$8,clock_timestamp())
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`,
      [event, actor, type, key, fingerprint, reason, details, receipt.originalId]);
    if (!operation) throw new SaleError(409, 'La clave ya está asociada a otra operación');
    const operationId = String(operation.id);
    if (ids.length) {
      const updated = await db.query(`
        WITH movements AS (
          INSERT INTO more_price.inventory_movements
            (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,
             sequence,previous_movement_id,effective_at,reason)
          SELECT o.id,o.event_id,s.product_id,o.user_id,o.type,i.qty,s.quantity,s.quantity+i.qty,
                 s.version+1,s.last_movement_id,o.effective_at,o.reason
          FROM more_price.operations o JOIN more_price.inventory_states s ON s.event_id=o.event_id
          JOIN unnest($2::uuid[],$3::numeric[]) i(id,qty) ON i.id=s.product_id
          WHERE o.id=$1
          RETURNING id,event_id,product_id,quantity_after,sequence
        )
        UPDATE more_price.inventory_states s
        SET quantity=m.quantity_after,version=m.sequence,last_movement_id=m.id
        FROM movements m WHERE s.event_id=m.event_id AND s.product_id=m.product_id
        RETURNING s.product_id`, [operationId, ids, qty]);
      if (updated.rows.length !== ids.length) throw new SaleError(409, 'No se pudo actualizar el inventario');
    }
    if (amount) {
      const updated = await db.query(`
        WITH movement AS (
          INSERT INTO more_price.financial_movements
            (operation_id,event_id,account_id,user_id,type,amount_delta,balance_before,balance_after,
             sequence,previous_movement_id,effective_at,reason)
          SELECT o.id,o.event_id,s.account_id,o.user_id,o.type,-$3::numeric,s.balance,s.balance-$3::numeric,
                 s.version+1,s.last_movement_id,o.effective_at,o.reason
          FROM more_price.operations o JOIN more_price.financial_states s ON s.event_id=o.event_id
          WHERE o.id=$1 AND s.account_id=$2 AND s.version<9223372036854775807
          RETURNING id,event_id,account_id,balance_after,sequence
        )
        UPDATE more_price.financial_states s
        SET balance=m.balance_after,version=m.sequence,last_movement_id=m.id
        FROM movement m WHERE s.event_id=m.event_id AND s.account_id=m.account_id
        RETURNING s.account_id`, [operationId, data.accountId, receipt.amount]);
      if (updated.rows.length !== 1) throw new SaleError(409, 'No se pudo actualizar la caja');
    }
    await db.query(`
      INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata,occurred_at)
      SELECT event_id,user_id,$2,'OPERATION',id,$3::jsonb,effective_at FROM more_price.operations WHERE id=$1`,
      [operationId, type + '_CONFIRMED', details]);
    await db.query('COMMIT');
    return {operationId, ...receipt};
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la corrección de venta'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createRefundHandler(options: {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
}) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        throw new SaleError(405, 'Método no permitido');
      }
      const actor = await options.authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const path = (request.url ?? '').split('/');
      const event = uuid(path[2]), saleId = uuid(path[4]);
      if (event !== process.env.TUKI_SHIFT_EVENT) throw new SaleError(403, 'Correcciones no habilitadas para este evento');
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const data = parseRefund(await readBody(request, 64 * 1024));
      reply(response, 200, await recordRefund(options.pool, event, uuid(actor), saleId, keys[0], data));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, {error: error.message});
      } else {
        reply(response, 500, {error: 'No se pudo registrar la corrección de la venta'});
        options.onError?.(error);
      }
    }
  };
}
