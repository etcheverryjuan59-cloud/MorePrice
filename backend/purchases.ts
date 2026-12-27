import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, decimal, units, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';
import { assertCashShift, lockCashRequest } from './cash-shifts.ts';

// La caja admite numeric(18,4). Los importes de compra se calculan en centésimos.
export const moneyLimit = 10n ** 16n;

type Purchase = {
  type: 'PURCHASE'; supplierId: string; payment: 'CASH' | 'TRANSFER' | 'CREDIT'; accountId: string | null;
  shiftId?: string; dueDate?: string; total: string; fingerprint: Buffer;
  items: { productId: string; quantity: string; unitCost: string; total: string }[];
};

type SupplierPayment = {
  type: 'SUPPLIER_PAYMENT'; supplierId: string; payment: 'CASH' | 'TRANSFER'; accountId: string | null;
  shiftId?: string; amount: string; fingerprint: Buffer;
  allocate(db: DatabaseClient): Promise<{
    balanceBefore: string; balanceAfter: string; allocations: { purchaseId: string; amount: string }[];
  }>;
};

function calendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function purchaseData(event: string, actor: string, body: Record<string, unknown>): Purchase {
  const { supplierId, payment, accountId, items, dueDate } = body;
  if (typeof supplierId !== 'string' || (payment !== 'CASH' && payment !== 'TRANSFER' && payment !== 'CREDIT')) {
    throw new SaleError(400, 'Indicá el proveedor y la forma de pago');
  }
  if (payment === 'CASH' && typeof accountId !== 'string') throw new SaleError(400, 'Elegí una caja');
  if (payment === 'TRANSFER' && accountId != null) throw new SaleError(400, 'La transferencia no usa caja');
  if (payment === 'CREDIT' && accountId !== undefined) throw new SaleError(400, 'La compra a crédito no usa caja');
  if (dueDate !== undefined && (payment !== 'CREDIT' || !calendarDate(dueDate))) {
    throw new SaleError(400, 'El vencimiento requiere una compra a crédito y una fecha válida AAAA-MM-DD');
  }
  if (!Array.isArray(items) || !items.length || items.length > 250) {
    throw new SaleError(400, 'La compra debe incluir entre 1 y 250 productos');
  }
  const selected = new Set<string>();
  let total = 0n;
  const lines = items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new SaleError(400, 'Artículo inválido');
    const productId = uuid(item.productId);
    if (selected.has(productId)) throw new SaleError(400, 'Hay productos repetidos en la compra');
    selected.add(productId);
    const quantity = units(item.quantity, 3);
    const cost = units(item.unitCost, 2);
    // Redondear cada renglón antes de sumar, sin usar aritmética de punto flotante.
    const amount = (quantity * cost + 500n) / 1000n;
    if (!amount || cost >= moneyLimit) throw new SaleError(400, 'Revisá la cantidad y el costo unitario');
    total += amount;
    if (total >= moneyLimit) throw new SaleError(400, 'La compra supera el máximo permitido');
    return { productId, quantity: decimal(quantity, 3), unitCost: decimal(cost, 2), total: decimal(amount, 2) };
  });
  lines.sort((a, b) => a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0);
  const supplier = uuid(supplierId);
  const account = typeof accountId === 'string' ? uuid(accountId) : null;
  if (body.shiftId!==undefined && (payment!=='CASH' || typeof body.shiftId!=='string')) throw new SaleError(400,'Turno inválido');
  const shiftId = body.shiftId===undefined ? undefined : uuid(body.shiftId);
  // No agregar valores nulos a la huella de compras anteriores.
  const fingerprint = createHash('sha256').update(JSON.stringify([
    'purchase-v1', event, actor, supplier, payment, account, lines, ...(dueDate ? [dueDate] : []),
    ...(shiftId ? [{shiftId}] : []),
  ])).digest();
  return { type: 'PURCHASE', supplierId: supplier, payment, accountId: account, dueDate, fingerprint,shiftId,
    items: lines, total: decimal(total, 2) };
}

// El llamador debe mantener abierta la transacción y revertir el lote entero ante un error.
export async function receiveInventory(
  db: DatabaseClient, event: string, actor: string, operationId: string,
  items: { productId: string; quantity: string }[], type: 'PURCHASE' | 'STOCK_IMPORT', reason: string,
) {
  if (!items.length || items.some(item => units(item.quantity, 3) === 0n)) {
    throw new SaleError(400, 'Indicá cantidades positivas para el ingreso de stock');
  }
  const ids = items.map(item => item.productId);
  const catalog = await db.query(`
    SELECT ep.product_id FROM more_price.event_products ep
    JOIN more_price.products p ON p.id=ep.product_id
    WHERE ep.event_id=$1 AND ep.product_id=ANY($2::uuid[])
      AND ep.status='ACTIVE' AND p.status='ACTIVE' AND ep.currency='UYU'
    ORDER BY ep.product_id FOR SHARE OF ep,p`, [event, ids]);
  if (catalog.rows.length !== ids.length) throw new SaleError(409, 'Revisá los productos activos del evento y su moneda');
  await db.query(`
    INSERT INTO more_price.inventory_states (event_id,product_id)
    SELECT $1,id FROM unnest($2::uuid[]) AS product(id) ORDER BY id
    ON CONFLICT (event_id,product_id) DO NOTHING`, [event, ids]);

  // Mismo orden de bloqueo que las ventas: productos por UUID, después la caja.
  const updated = await db.query(`
    WITH locked AS (
      SELECT s.product_id,s.quantity,s.version,s.last_movement_id,line.delta
      FROM more_price.inventory_states s
      JOIN unnest($2::uuid[], $3::numeric[]) AS line(product_id,delta) ON line.product_id=s.product_id
      WHERE s.event_id=$1 ORDER BY s.product_id FOR UPDATE OF s
    ), movements AS (
      INSERT INTO more_price.inventory_movements
        (event_id,operation_id,user_id,product_id,type,quantity_delta,quantity_before,quantity_after,
         sequence,previous_movement_id,effective_at,reason)
      SELECT $1,$4,$5,product_id,$6,delta,quantity,quantity+delta,version+1,last_movement_id,
             (SELECT effective_at FROM more_price.operations WHERE id=$4),$7
      FROM locked WHERE delta>0 AND quantity+delta<1000000000000000
      RETURNING id,product_id,quantity_after,sequence
    )
    UPDATE more_price.inventory_states s
    SET quantity=m.quantity_after,version=m.sequence,last_movement_id=m.id
    FROM movements m WHERE s.event_id=$1 AND s.product_id=m.product_id
    RETURNING s.product_id`, [event, ids, items.map(item => item.quantity), operationId, actor, type, reason]);
  if (updated.rows.length !== ids.length) throw new SaleError(409, 'El stock resultante está fuera del rango permitido');
}

async function payCash(
  db: DatabaseClient, event: string, actor: string, operationId: string, accountId: string, total: string, reason: string,shiftId?:string,
) {
  const {rows: [cash]} = await db.query(`
    SELECT s.balance,s.version,s.last_movement_id FROM more_price.financial_states s
    JOIN more_price.accounts a ON a.id=s.account_id AND a.event_id=s.event_id
    WHERE s.event_id=$1 AND s.account_id=$2 AND a.status='ACTIVE' AND a.type='CASH' AND a.currency='UYU'
    FOR UPDATE OF s FOR SHARE OF a`, [event, accountId]);
  if (!cash) throw new SaleError(409, 'La caja no está disponible para este evento en UYU');
  await assertCashShift(db,event,accountId,actor,shiftId);
  if (String(cash.balance).startsWith('-') || units(String(cash.balance), 4) < units(total, 4)) {
    throw new SaleError(409, 'Saldo insuficiente en caja para realizar el pago');
  }
  const updated = await db.query(`
    WITH movement AS (
      INSERT INTO more_price.financial_movements
        (operation_id,event_id,account_id,user_id,type,amount_delta,balance_before,balance_after,
         sequence,previous_movement_id,effective_at,reason)
      VALUES ($1,$2,$3,$4,'CASH_EXPENSE',-$5::numeric,$6::numeric,$6::numeric-$5::numeric,
              $7::bigint+1,$8,(SELECT effective_at FROM more_price.operations WHERE id=$1),$9)
      RETURNING id,balance_after,sequence
    )
    UPDATE more_price.financial_states s
    SET balance=m.balance_after,version=m.sequence,last_movement_id=m.id
    FROM movement m WHERE s.event_id=$2 AND s.account_id=$3
    RETURNING s.account_id`, [operationId, event, accountId, actor, total, cash.balance, cash.version,
      cash.last_movement_id, reason]);
  if (updated.rows.length !== 1) throw new SaleError(409, 'No se pudo registrar el egreso de caja');
}

function receipt(operationId: string, type: string, notes: Record<string, unknown>) {
  if (type === 'SUPPLIER_PAYMENT') return {operationId, ...notes};
  const {total, payment, supplierName, dueDate} = notes;
  return {operationId, total, payment, supplierName, dueDate};
}

async function confirmOperation(
  pool: DatabasePool, event: string, actor: string, key: string, action: Purchase | SupplierPayment,
) {
  const {type, supplierId, payment, accountId, fingerprint} = action;
  const trial = process.env.VERCEL_ENV === 'preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT === event;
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
    if (!permission) throw new SaleError(403, 'No tenés permiso para operar con proveedores en este evento');
    await lockCashRequest(db, event, key);

    // Este bloqueo serializa compras y pagos del mismo proveedor. En READ COMMITTED las
    // consultas posteriores ven el saldo ya confirmado por quien tuvo el bloqueo antes.
    const live=process.env.VERCEL_ENV==='production' && process.env.TUKI_SHIFT_EVENT===event;
    const {rows: [supplier]} = await db.query(`
      SELECT name FROM more_price.suppliers
      WHERE id=$1 AND notes=$2 AND status='ACTIVE' AND ($3::boolean OR email LIKE '%@proveedores.example.invalid')
      FOR UPDATE`, [supplierId, 'Tuki bebidas ' + event, live]);
    // Resolver el reintento antes de validar la deuda: un pago total ya dejó el saldo en cero.
    const {rows: [prior]} = await db.query(`
      SELECT id,CASE WHEN user_id=$3 AND request_fingerprint=$4 AND type=$5 AND status='CONFIRMED'
                     THEN notes::jsonb END AS details
      FROM more_price.operations WHERE event_id=$1 AND idempotency_key=$2`,
      [event, key, actor, fingerprint, type]);
    if (prior) {
      if (!prior.details) throw new SaleError(409, 'La clave ya está asociada a otra operación');
      await db.query('COMMIT');
      return receipt(String(prior.id), type, prior.details as Record<string, unknown>);
    }
    if (!supplier) throw new SaleError(409, 'El proveedor no está activo en este evento');
    if (permission.status !== 'ACTIVE') throw new SaleError(409, 'El evento no está activo para operar con proveedores');

    const supplierName = String(supplier.name);
    const method = {CASH: 'en efectivo', TRANSFER: 'por transferencia', CREDIT: 'a crédito'}[payment];
    const reason = (type === 'PURCHASE' ? 'Compra a ' : 'Pago a ') + supplierName + ' ' + method;
    const details = type === 'PURCHASE'
      ? {total: action.total, items: action.items, dueDate: action.dueDate}
      : {amount: action.amount, ...await action.allocate(db)};
    const notes = {supplierId, supplierName, payment, ...details};
    // now() marcaría el inicio de la transacción, incluso si esperó a una anterior.
    // Mantener orden estricto en el extracto del proveedor también a precisión de milisegundos.
    const {rows: [operation]} = await db.query(`
      INSERT INTO more_price.operations
        (event_id,user_id,type,status,idempotency_key,request_fingerprint,reason,notes,effective_at)
      SELECT $1,$2,$3,'CONFIRMED',$4,$5,$6,$7,
             greatest(clock_timestamp(),max(effective_at)+interval '1 millisecond')
      FROM more_price.operations
      WHERE event_id=$1 AND type IN ('PURCHASE','SUPPLIER_PAYMENT') AND status='CONFIRMED'
        AND CASE WHEN notes IS JSON OBJECT THEN notes::jsonb->>'supplierId' END=$8
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`,
      [event, actor, type, key, fingerprint, reason, JSON.stringify(notes), supplierId]);
    if (!operation) throw new SaleError(409, 'La clave ya está asociada a otra operación');
    const operationId = String(operation.id);
    if (type === 'PURCHASE') await receiveInventory(db, event, actor, operationId, action.items, type, reason);
    const amount = type === 'PURCHASE' ? action.total : action.amount;
    if (accountId) await payCash(db, event, actor, operationId, accountId, amount, reason,action.shiftId);
    const metadata = JSON.stringify({supplierId, payment, currency: 'UYU', accountId,
      ...(type === 'PURCHASE' ? {total: amount, lines: action.items.length, dueDate: action.dueDate} : details)});
    await db.query(`
      INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata,occurred_at)
      SELECT $1,$2,$5,'OPERATION',id,$4::jsonb,effective_at FROM more_price.operations WHERE id=$3`,
      [event, actor, operationId, metadata, type + '_CONFIRMED']);
    await db.query('COMMIT');
    return receipt(operationId, type, notes);
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir la operación'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export type SupplierHandlerOptions = {
  pool: DatabasePool; authenticate(request: IncomingMessage): Promise<string | null>; onError?(error: unknown): void;
};

export function createSupplierHandler(
  options: SupplierHandlerOptions,
  parse: (event: string, actor: string, body: Record<string, unknown>) => Purchase | SupplierPayment,
) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        throw new SaleError(405, 'Método no permitido');
      }
      const actor = await options.authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const event = uuid((request.url ?? '').split('/')[2]);
      const body = await readBody(request, 64 * 1024);
      const user = uuid(actor);
      reply(response, 200, await confirmOperation(options.pool, event, user, keys[0], parse(event, user, body)));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, {error: error.message});
      } else {
        reply(response, 500, {error: 'No se pudo registrar la operación con el proveedor'});
        options.onError?.(error);
      }
    }
  };
}

export function createPurchaseHandler(options: SupplierHandlerOptions) {
  return createSupplierHandler(options, purchaseData);
}
