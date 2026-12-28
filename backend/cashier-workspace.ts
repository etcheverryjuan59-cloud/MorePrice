import { SaleError, type DatabaseClient } from './cash-sale.ts';
import { cashierRevision } from './cash-shifts.ts';
import { visibleSku } from './purchases-import.ts';

type Row = Record<string, unknown>;

// El llamador fijó la identidad y la membresía dentro de la misma transacción de lectura.
// La proyección es independiente del informe del evento. Agregar un campo al informe
// general nunca lo convierte automáticamente en un campo visible para el cajero.
export async function cashierWorkspace(db: DatabaseClient, event: Row, actor: string) {
  const eventId = String(event.id);
  if (eventId !== process.env.TUKI_SHIFT_EVENT) throw new SaleError(403, 'Caja no habilitada');
  const {rows:[user]} = await db.query(`
    SELECT u.display_name AS name FROM more_price.users u
    JOIN more_price.event_users eu ON u.id=eu.user_id
    JOIN more_price.events e ON e.id=eu.event_id
    WHERE u.id=$2 AND u.status='ACTIVE' AND eu.role='OPERATOR'
      AND eu.event_id=$1 AND e.code='TUKI-BEBIDAS-V1'`, [eventId,actor]);
  if (!user) throw new SaleError(403, 'Sin acceso a esta caja');

  // Solo la oferta vigente que necesita el punto de venta para validar el pedido.
  const {rows:products} = await db.query(`
    SELECT ep.product_id AS id, p.sku, p.name, p.unit, p.tax_rate AS "taxRate",
           ep.sale_price AS price, ep.currency, COALESCE(st.quantity,0) AS quantity
    FROM more_price.event_products ep JOIN more_price.products p ON p.id=ep.product_id
    LEFT JOIN more_price.inventory_states st USING (event_id,product_id)
    WHERE ep.event_id=$1 AND ep.status='ACTIVE' AND p.status='ACTIVE'
    ORDER BY p.name, ep.product_id`, [eventId]);
  for (const p of products) if (typeof p.sku==='string') p.sku=visibleSku(eventId,p.sku);

  const {rows:operations} = await db.query(`
    SELECT o.id, o.type, o.status, o.effective_at AS at, o.reason, o.user_id AS "operatorId",
           true AS mine, u.display_name AS operator, s.id AS "saleId", s.total, s.currency,
           '[]'::jsonb AS stock, '[]'::jsonb AS cash,
           (SELECT jsonb_agg(jsonb_build_object('id',i.product_id,'name',p.name,'quantity',i.quantity::text,
             'price',i.unit_price::text,'amount',i.line_total::text) ORDER BY i.id)
            FROM more_price.sale_items i JOIN more_price.products p ON p.id=i.product_id
            WHERE i.sale_id=s.id AND i.event_id=$1) AS items,
           (SELECT jsonb_agg(jsonb_build_object('method',p.method,'amount',p.amount::text,
             'currency',p.currency) ORDER BY p.id) FROM more_price.payments p
            WHERE p.sale_id=s.id AND p.operation_id=o.id AND p.status='CONFIRMED') AS payments
    FROM more_price.operations o
    JOIN more_price.users u ON u.id=o.user_id
    JOIN more_price.sales s ON s.operation_id=o.id AND s.event_id=o.event_id AND s.user_id=o.user_id
    WHERE o.event_id=$1 AND o.user_id=$2 AND o.type='SALE'
      AND o.status='CONFIRMED' AND s.status='CONFIRMED'
    ORDER BY o.effective_at DESC,o.id DESC`,[eventId,actor]);
  const sales = new Map(operations.map(sale=>[sale.id,sale]));

  // La frontera se ordena igual que al confirmar una apertura. A un tercero se le
  // comunica únicamente la disponibilidad, nunca el nombre, el cierre ni el saldo.
  const {rows:states} = await db.query(`
    SELECT a.id, a.name, a.currency, f.version::text AS version, last.id AS boundary,
           last.type='CASH_OPEN' AND last.user_id<>$2 AS busy,
           CASE WHEN last.user_id=$2 AND last.type='CASH_OPEN' THEN f.balance END AS balance,
           CASE WHEN last.user_id=$2 THEN last.notes::jsonb->>'shiftId' END AS shift_id
    FROM more_price.accounts a
    JOIN more_price.financial_states f ON f.account_id=a.id AND f.event_id=a.event_id
    LEFT JOIN LATERAL (
      SELECT id,type,user_id,notes FROM more_price.operations
      WHERE event_id=a.event_id AND status='CONFIRMED' AND type IN ('CASH_OPEN','CASH_CLOSE')
        AND CASE WHEN notes IS JSON OBJECT THEN notes::jsonb->>'accountId' END=a.id::text
      ORDER BY effective_at DESC,id DESC LIMIT 1
    ) last ON true
    WHERE a.event_id=$1 AND a.type='CASH' AND a.status='ACTIVE' AND a.currency='UYU'
    ORDER BY a.name,a.id`,[eventId,actor]);

  const accounts: Row[] = [];
  for (const state of states) {
    const accountId=String(state.id);
    const account: Row = {id:accountId, name:state.name, currency:state.currency, busy:!!state.busy};
    accounts.push(account);
    // Tampoco exponer cambios de revisión que permitan contar cobros ajenos.
    if (state.busy) continue;
    account.revision=cashierRevision(eventId,actor,accountId,String(state.version),state.boundary as string|null);
    if (!state.shift_id) continue;
    const {rows:limits} = await db.query(`
      SELECT id,type,effective_at AS at,notes::jsonb AS details FROM more_price.operations
      WHERE event_id=$1 AND user_id=$2 AND status='CONFIRMED'
        AND ((type='CASH_OPEN' AND id=$3) OR (type='CASH_CLOSE' AND id=$4))
        AND CASE WHEN notes IS JSON OBJECT THEN notes::jsonb->>'accountId' END=$5`,
      [eventId,actor,state.shift_id,state.boundary,accountId]);
    const open=limits.find(r=>r.type==='CASH_OPEN');
    const close=limits.find(r=>r.type==='CASH_CLOSE');
    if (!open || (!close && open.id!==state.boundary)) continue;
    const opening=open.details as Row;
    const closing=close?.details as Row|undefined;
    const start=BigInt(String(opening.versionAfter));
    const end=BigInt(String(closing?.versionBefore??state.version));
    const {rows:entries}=await db.query(`
      SELECT m.operation_id, m.balance_before AS before, m.balance_after AS after,
             m.amount_delta AS delta, (m.sequence-$4::bigint)::text AS sequence
      FROM more_price.financial_movements m
      WHERE m.event_id=$1 AND m.account_id=$2 AND m.user_id=$3 AND m.type='CASH_RECEIPT'
        AND m.sequence>$4 AND m.sequence<=$5 ORDER BY m.sequence`,
      [eventId,accountId,actor,String(start),String(end)]);

    // Un cierre antiguo de alguien que era administrador puede contener pagos
    // y retiros. No mostrar un informe parcial ni exponer esos movimientos.
    if (BigInt(entries.length)!==end-start || entries.some(m=>!sales.has(m.operation_id))) {
      if (close) continue;
      throw new SaleError(409,'No se pudo conciliar tu turno. Consultá con Administración.');
    }
    for (const {operation_id,...entry} of entries) {
      const sale=sales.get(operation_id)!;
      sale.cash=[{...entry,id:accountId,name:account.name,currency:account.currency,type:'CASH'}];
    }
    const common={operator:user.name,operatorId:actor,mine:true,status:'CONFIRMED',stock:[],cash:[],items:[],payments:[]};
    const base={accountId,shiftId:open.id};
    operations.push({...common,id:open.id,type:open.type,at:open.at,reason:'Apertura de turno',
      shift:{...base,after:opening.after,versionAfter:'0'}});
    if (close && closing) {
      operations.push({...common,id:close.id,type:close.type,at:close.at,reason:'Cierre de turno',
        shift:{...base,versionBefore:String(end-start),before:closing.before,after:closing.after,
          difference:closing.difference,reason:closing.reason,denominations:closing.denominations}});
    } else {
      account.balance=state.balance;
      account.version=String(end-start);
    }
  }
  return {event,userId:actor,cashier:true,products,accounts,operations,members:[],teamAudit:[],
    identity:{name:user.name,platformAdmin:false,drinksTest:true},
    drinks:{customers:[],suppliers:[],live:true,shifts:true,trial:false}};
}
