import type { DatabaseClient } from './cash-sale.ts';

// The caller has checked membership inside the same repeatable-read snapshot.
export async function loadWorkspace(db: DatabaseClient, eventId: string, actor: string) {
  const { rows: operations } = await db.query(`
    SELECT o.id, o.type, o.status, o.effective_at AS at, o.reason, o.source,
           o.user_id AS "operatorId", o.user_id=$2 AS mine,
           CASE WHEN o.type IN ('SALE_RETURN','SALE_VOID') AND o.notes IS JSON OBJECT
             THEN o.notes::jsonb END AS refund,
           CASE WHEN o.type IN ('CASH_OPEN','CASH_CLOSE','CASH_IN','CASH_OUT')
             AND o.notes IS JSON OBJECT THEN o.notes::jsonb END AS shift,
           CASE WHEN o.notes ~ '^TB-CLI-[0-9]{3}$' THEN o.notes END AS "testCustomer",
           CASE WHEN o.type='PURCHASE' AND o.notes IS JSON OBJECT THEN o.notes::jsonb END AS purchase,
           CASE WHEN o.type='SUPPLIER_PAYMENT' AND o.notes IS JSON OBJECT THEN o.notes::jsonb END AS "supplierPayment",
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
    WHERE o.event_id=$1 AND o.status='CONFIRMED' ORDER BY o.effective_at DESC,o.id DESC`, [eventId,actor]);
  const {rows:[identity]} = await db.query(`SELECT u.display_name AS name, e.code='TUKI-BEBIDAS-V1' AS "drinksTest",
    EXISTS(SELECT 1 FROM more_price.platform_admins WHERE user_id=u.id) AS "platformAdmin"
    FROM more_price.users u JOIN more_price.events e ON e.id=$2 WHERE u.id=$1`,[actor,eventId]);
  const managesTeam = identity.platformAdmin && (process.env.VERCEL_ENV!=='production' || !process.env.TUKI_ADMIN_ID || actor===process.env.TUKI_ADMIN_ID);
  const members = managesTeam ? (await db.query(`SELECT u.id,u.display_name AS name,u.email,eu.role,u.status,
    EXISTS(SELECT FROM more_price.platform_admins a WHERE a.user_id=u.id) AS "platformAdmin",
    EXISTS(SELECT FROM more_price.user_credentials c WHERE c.user_id=u.id) AS activated
    FROM more_price.event_users eu JOIN more_price.users u ON u.id=eu.user_id
    WHERE eu.event_id=$1 AND EXISTS(SELECT 1 FROM more_price.event_users WHERE event_id=$1 AND user_id=$2 AND role='ADMIN')
    ORDER BY u.display_name`,[eventId,actor])).rows : [];
  if (identity.drinksTest) {
    const scope=['Tuki bebidas '+eventId];
    const live=process.env.VERCEL_ENV==='production' && process.env.TUKI_SHIFT_EVENT===eventId;
    // Lista explícita de campos públicos para el titular. Nunca enviar el hash de una invitación.
    const teamAudit = live && members.length ? (await db.query(`
      SELECT action,actor_user_id AS "actorId",entity_id AS "userId",occurred_at AS at,
             metadata->>'role' AS role,metadata->>'previousRole' AS "previousRole",
             metadata->>'expiresAt' AS "expiresAt"
      FROM more_price.audit_log WHERE event_id=$1 AND entity_type='USER'
        AND action IN ('STAFF_INVITED','STAFF_RENEWED','STAFF_ACTIVATED','STAFF_ROLE','STAFF_SUSPENDED','STAFF_RESTORED')
      ORDER BY occurred_at DESC`,[eventId])).rows : [];
    const {rows:customers}=await db.query(`SELECT document AS id, name, email, address AS city
      FROM more_price.customers WHERE notes=$1 AND document_type='OTRO' AND document ~ '^TB-CLI-[0-9]{3}$'
      AND status='ACTIVE' ORDER BY name`,scope);
    const {rows:suppliers}=await db.query(`SELECT id AS "supplierId",
      CASE WHEN $2::boolean THEN id::text ELSE split_part(email,'@',1) END AS id,
      name, email, phone, contact_name AS contact, address AS city
      FROM more_price.suppliers WHERE notes=$1 AND ($2::boolean OR email LIKE '%@proveedores.example.invalid')
      AND status='ACTIVE' ORDER BY name`,[scope[0],live]);
    const trial = process.env.VERCEL_ENV==='preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT===eventId;
    return {operations,identity,members,teamAudit,drinks:{customers,suppliers,trial,live,shifts:process.env.TUKI_SHIFT_EVENT===eventId}};
  }
  return {operations,identity,members};
}

