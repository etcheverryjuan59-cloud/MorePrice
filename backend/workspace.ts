import type { DatabaseClient } from './cash-sale.ts';

// The caller has checked membership inside the same repeatable-read snapshot.
export async function loadWorkspace(db: DatabaseClient, eventId: string, actor: string) {
  const { rows: operations } = await db.query(`
    SELECT o.id, o.type, o.status, o.effective_at AS at, o.reason, o.source,
           u.display_name AS operator, s.id AS "saleId", s.total, s.currency,
           coalesce(lines.items,'[]') AS items, coalesce(paid.items,'[]') AS payments,
           coalesce(stock.items,'[]') AS stock, coalesce(cash.items,'[]') AS cash
    FROM more_price.operations o
    JOIN more_price.users u ON u.id=o.user_id
    LEFT JOIN more_price.sales s ON s.operation_id=o.id AND s.status='CONFIRMED'
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',i.product_id,'name',p.name,'quantity',i.quantity::text,
        'price',i.unit_price::text,'amount',i.line_total::text) ORDER BY i.id) items
      FROM more_price.sale_items i JOIN more_price.products p ON p.id=i.product_id WHERE i.sale_id=s.id
    ) lines ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',p.id,'method',p.method,'amount',p.amount::text,
        'currency',p.currency,'accountId',p.account_id,'settledAt',p.settled_at) ORDER BY p.id) items
      FROM more_price.payments p WHERE p.operation_id=o.id AND p.status='CONFIRMED'
    ) paid ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',m.product_id,'name',p.name,'before',m.quantity_before::text,
        'after',m.quantity_after::text,'delta',m.quantity_delta::text,'sequence',m.sequence::text) ORDER BY m.sequence,m.id) items
      FROM more_price.inventory_movements m JOIN more_price.products p ON p.id=m.product_id WHERE m.operation_id=o.id
    ) stock ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'type',a.type,'currency',a.currency,
        'before',m.balance_before::text,'after',m.balance_after::text,'delta',m.amount_delta::text,
        'sequence',m.sequence::text) ORDER BY m.sequence,m.id) items
      FROM more_price.financial_movements m JOIN more_price.accounts a ON a.id=m.account_id WHERE m.operation_id=o.id
    ) cash ON true
    WHERE o.event_id=$1 AND o.status='CONFIRMED' ORDER BY o.effective_at DESC,o.id DESC`, [eventId]);
  const {rows:[identity]} = await db.query(`SELECT u.display_name AS name,
    EXISTS(SELECT 1 FROM more_price.platform_admins WHERE user_id=u.id) AS "platformAdmin"
    FROM more_price.users u WHERE u.id=$1`,[actor]);
  const members = identity.platformAdmin ? (await db.query(`SELECT u.display_name AS name,u.email,eu.role
    FROM more_price.event_users eu JOIN more_price.users u ON u.id=eu.user_id
    WHERE eu.event_id=$1 AND EXISTS(SELECT 1 FROM more_price.event_users WHERE event_id=$1 AND user_id=$2 AND role='ADMIN')
    ORDER BY u.display_name`,[eventId,actor])).rows : [];
  return {operations,identity,members};
}

