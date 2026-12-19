import { createHash } from 'node:crypto';
import { SaleError, decimal, units, uuid, type DatabaseClient } from './cash-sale.ts';
import { createSupplierHandler, moneyLimit, type SupplierHandlerOptions } from './purchases.ts';

// Se ejecuta dentro de la transacción que mantiene bloqueado el proveedor.
// Un pago dirigido se imputa solo a esa compra. El saldo informado siempre es
// el del proveedor completo y las imputaciones se guardan como datos históricos.
async function allocate(
  db: DatabaseClient, event: string, supplierId: string, purchaseId: string | null, amount: bigint,
) {
  const {rows} = await db.query(`
    WITH documents AS (
      SELECT id,type,effective_at,CASE WHEN notes IS JSON OBJECT THEN notes::jsonb END AS data
      FROM more_price.operations
      WHERE event_id=$1 AND status='CONFIRMED' AND type IN ('PURCHASE','SUPPLIER_PAYMENT')
    ), paid AS (
      SELECT line."purchaseId",sum(line.amount) AS amount
      FROM documents d CROSS JOIN LATERAL jsonb_to_recordset(d.data->'allocations')
        AS line("purchaseId" uuid,amount numeric)
      WHERE d.type='SUPPLIER_PAYMENT' AND d.data->>'supplierId'=$2
      GROUP BY line."purchaseId"
    )
    SELECT d.id,((d.data->>'total')::numeric-coalesce(paid.amount,0))::text AS remaining
    FROM documents d LEFT JOIN paid ON paid."purchaseId"=d.id
    WHERE d.type='PURCHASE' AND d.data->>'supplierId'=$2 AND d.data->>'payment'='CREDIT'
    ORDER BY d.effective_at,d.id`, [event, supplierId]);

  let balance = 0n, unallocated = amount;
  const allocations: { purchaseId: string; amount: string }[] = [];
  for (const row of rows) {
    const remaining = units(String(row.remaining), 2);
    balance += remaining;
    if (!remaining || !unallocated || (purchaseId && purchaseId !== row.id)) continue;
    const applied = unallocated < remaining ? unallocated : remaining;
    allocations.push({purchaseId: String(row.id), amount: decimal(applied, 2)});
    unallocated -= applied;
  }
  if (unallocated) {
    throw new SaleError(409, purchaseId
      ? 'La compra no tiene saldo suficiente con este proveedor'
      : 'El importe supera el saldo pendiente del proveedor');
  }
  return {balanceBefore: decimal(balance, 2), balanceAfter: decimal(balance - amount, 2), allocations};
}

export function createSupplierPaymentHandler(options: SupplierHandlerOptions) {
  return createSupplierHandler(options, (event, actor, body) => {
    const {supplierId, purchaseId, payment, accountId, amount} = body;
    if (typeof supplierId !== 'string' || (purchaseId !== undefined && typeof purchaseId !== 'string')) {
      throw new SaleError(400, 'Revisá el proveedor y la compra');
    }
    if (payment !== 'CASH' && payment !== 'TRANSFER') throw new SaleError(400, 'Elegí efectivo o transferencia');
    if (payment === 'CASH' && typeof accountId !== 'string') throw new SaleError(400, 'Elegí una caja');
    if (payment === 'TRANSFER' && accountId !== undefined) throw new SaleError(400, 'La transferencia no usa caja');
    const supplier = uuid(supplierId);
    const purchase = purchaseId === undefined ? null : uuid(purchaseId);
    const account = typeof accountId === 'string' ? uuid(accountId) : null;
    if (body.shiftId!==undefined && (payment!=='CASH'||typeof body.shiftId!=='string')) throw new SaleError(400,'Turno inválido');
    const shiftId=body.shiftId===undefined?undefined:uuid(body.shiftId);
    if (typeof amount !== 'string') throw new SaleError(400, 'Indicá el importe del pago');
    const cents = units(amount, 2);
    if (!cents || cents >= moneyLimit) throw new SaleError(400, 'El importe del pago está fuera de rango');
    const value = decimal(cents, 2);
    const fingerprint = createHash('sha256').update(JSON.stringify([
      'supplier-payment-v1', event, actor, supplier, purchase, payment, account, value,
      ...(shiftId ? [{shiftId}] : []),
    ])).digest();
    return {
      type: 'SUPPLIER_PAYMENT', supplierId: supplier, payment, accountId: account, amount: value, fingerprint,shiftId,
      allocate: db => allocate(db, event, supplier, purchase, cents),
    };
  });
}
