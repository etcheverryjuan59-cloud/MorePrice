import { loadWorkspace } from './workspace.ts';
import { cashierWorkspace } from './cashier-workspace.ts';
import { visibleSku } from './purchases-import.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, type DatabaseClient, type DatabasePool } from './cash-sale.ts';

export interface CatalogHttpOptions {
  pool: DatabasePool;
  authenticate(request: IncomingMessage): Promise<string | null>;
  onError?(error: unknown): void;
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const memberEvents = `
  SELECT e.id, e.name, e.status, e.base_currency AS currency, eu.role,
         e.starts_at AS "startsAt", e.ends_at AS "endsAt"
  FROM more_price.event_users eu
  JOIN more_price.users u ON u.id = eu.user_id
  JOIN more_price.events e ON e.id = eu.event_id
  WHERE eu.user_id = $1 AND u.status = 'ACTIVE'`;

async function loadCatalog(db: DatabaseClient, event: Record<string, unknown>, userId: string, includeSummary = true) {
  const args = [event.id];
  const products = await db.query(`
    SELECT ep.product_id AS id, p.sku, p.name, p.unit, p.tax_rate AS "taxRate", ep.sale_price AS price, ep.currency,
           COALESCE(st.quantity, 0) AS quantity, COALESCE(sold.quantity, 0) - COALESCE(corrected.quantity, 0) AS "soldQuantity"
    FROM more_price.event_products ep
    JOIN more_price.products p ON p.id = ep.product_id
    LEFT JOIN more_price.inventory_states st USING (event_id, product_id)
    LEFT JOIN (
      SELECT i.product_id, sum(i.quantity) AS quantity
      FROM more_price.sale_items i
      JOIN more_price.sales s ON s.id = i.sale_id
      JOIN more_price.operations o ON o.id = s.operation_id
      WHERE i.event_id = $1 AND s.status = 'CONFIRMED' AND o.status = 'CONFIRMED'
      GROUP BY i.product_id
    ) sold ON sold.product_id = ep.product_id
    LEFT JOIN (
      SELECT i."productId",sum(i.quantity) AS quantity
      FROM more_price.operations o
      CROSS JOIN LATERAL jsonb_to_recordset(CASE
        WHEN o.type IN ('SALE_RETURN','SALE_VOID') AND o.notes IS JSON OBJECT THEN o.notes::jsonb->'items'
        END) AS i("productId" uuid, quantity numeric)
      WHERE o.event_id=$1 AND o.status='CONFIRMED' AND o.type IN ('SALE_RETURN','SALE_VOID')
      GROUP BY i."productId"
    ) corrected ON corrected."productId" = ep.product_id
    WHERE ep.event_id = $1 AND ep.status = 'ACTIVE' AND p.status = 'ACTIVE'
    ORDER BY p.name, ep.product_id`, args);
  for (const p of products.rows) if (typeof p.sku === 'string') p.sku = visibleSku(String(event.id),p.sku);
  const accounts = await db.query(`
    SELECT a.id, a.name, a.currency, f.balance, f.version::text AS version
    FROM more_price.accounts a JOIN more_price.financial_states f ON f.account_id = a.id
    WHERE a.event_id = $1 AND a.type = 'CASH' AND a.status = 'ACTIVE'
    ORDER BY a.name, a.id`, args);
  if (!includeSummary) return { event, userId, products: products.rows, accounts: accounts.rows };
  const byCurrency = await db.query(`
    SELECT s.currency, count(*)::text AS "salesCount", sum(s.total)::text AS "salesAmount"
    FROM more_price.sales s JOIN more_price.operations o ON o.id = s.operation_id
    WHERE s.event_id = $1 AND s.status = 'CONFIRMED' AND o.status = 'CONFIRMED'
    GROUP BY s.currency ORDER BY s.currency`, args);
  const recentSales = await db.query(`
    SELECT recent.*, lines.items
    FROM (
      SELECT s.id AS "saleId", o.id AS "operationId", s.total, s.currency,
             s.created_at AS "createdAt", u.display_name AS "user"
      FROM more_price.sales s
      JOIN more_price.operations o ON o.id = s.operation_id
      JOIN more_price.users u ON u.id = s.user_id
      WHERE s.event_id = $1 AND s.status = 'CONFIRMED' AND o.status = 'CONFIRMED'
      ORDER BY s.created_at DESC, s.id DESC LIMIT 10
    ) recent
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productId', i.product_id, 'name', p.name, 'quantity', i.quantity::text
      ) ORDER BY i.id), '[]'::jsonb) AS items
      FROM more_price.sale_items i JOIN more_price.products p ON p.id = i.product_id
      WHERE i.sale_id = recent."saleId"
    ) lines
    ORDER BY recent."createdAt" DESC, recent."saleId" DESC`, args);

  return { event, userId, products: products.rows, accounts: accounts.rows,
    summary: { byCurrency: byCurrency.rows, recentSales: recentSales.rows } };
}

async function loadLedger(db: DatabaseClient, eventId: string, productId: string, accountId: string) {
  const { rows: [states] } = await db.query(`
    SELECT st.quantity, st.version AS stock_version, st.last_movement_id AS stock_last,
           fs.balance, fs.version AS cash_version, fs.last_movement_id AS cash_last
    FROM more_price.event_products ep
    JOIN more_price.accounts a ON a.event_id = ep.event_id AND a.id = $3
    LEFT JOIN more_price.inventory_states st ON st.event_id = ep.event_id AND st.product_id = ep.product_id
    LEFT JOIN more_price.financial_states fs ON fs.account_id = a.id
    WHERE ep.event_id = $1 AND ep.product_id = $2`, [eventId, productId, accountId]);
  if (!states) throw new SaleError(404, 'Producto o cuenta inexistente en el evento');

  const inventory = await db.query(`
    SELECT m.id, m.previous_movement_id AS "previousMovementId", m.operation_id AS "operationId",
           m.type, m.quantity_delta AS delta, m.quantity_before AS "before", m.quantity_after AS "after",
           m.sequence, m.effective_at AS "at", u.display_name AS "user",
           COALESCE(m.reason, o.reason) AS reason
    FROM more_price.inventory_movements m
    JOIN more_price.users u ON u.id = m.user_id
    JOIN more_price.operations o ON o.id = m.operation_id
    WHERE m.event_id = $1 AND m.product_id = $2
    ORDER BY m.sequence DESC LIMIT 100`, [eventId, productId]);
  const cash = await db.query(`
    SELECT m.id, m.previous_movement_id AS "previousMovementId", m.operation_id AS "operationId",
           m.type, m.amount_delta AS delta, m.balance_before AS "before", m.balance_after AS "after",
           m.sequence, m.effective_at AS "at", u.display_name AS "user",
           COALESCE(m.reason, o.reason) AS reason
    FROM more_price.financial_movements m
    JOIN more_price.users u ON u.id = m.user_id
    JOIN more_price.operations o ON o.id = m.operation_id
    WHERE m.event_id = $1 AND m.account_id = $2
    ORDER BY m.sequence DESC LIMIT 100`, [eventId, accountId]);
  return {
    inventory: inventory.rows.reverse(), cash: cash.rows.reverse(),
    state: {
      inventory: states.stock_version === null ? null : {
        quantity: states.quantity, version: states.stock_version, lastMovementId: states.stock_last,
      },
      cash: states.cash_version === null ? null : {
        balance: states.balance, version: states.cash_version, lastMovementId: states.cash_last,
      },
    },
  };
}

export function createCatalogHandler({ pool, authenticate, onError }: CatalogHttpOptions) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    const reply = (status: number, body: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    };
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const list = url.pathname === '/events';
      const match = url.pathname.match(/^\/events\/([0-9a-f-]{36})\/(catalog|ledger|workspace)$/i);
      if (!list && (!match || !uuid.test(match[1]))) return reply(404, { error: 'Ruta inexistente' });
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return reply(405, { error: 'Método no permitido' });
      }
      const actor = await authenticate(request);
      if (!actor) throw new SaleError(401, 'Autenticación requerida');
      const productId = url.searchParams.get('productId') ?? '';
      const accountId = url.searchParams.get('accountId') ?? '';

      const db = await pool.connect();
      let inTransaction = false;
      let releaseError: Error | undefined;
      try {
        if (!match) {
          const events = await db.query(memberEvents + `
            ORDER BY (e.status = 'ACTIVE') DESC, e.starts_at DESC NULLS LAST, e.name, e.id`, [actor]);
          return reply(200, { events: events.rows });
        }

        // Event membership, stock and money must reflect the same committed instant.
        await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        inTransaction = true;
        const { rows: [event] } = await db.query(memberEvents + ' AND e.id = $2', [actor, match[1]]);
        if (!event) throw new SaleError(403, 'Sin acceso a este evento');
        const route = match[2].toLowerCase();
        let result;
        if (event.role === 'OPERATOR' && process.env.VERCEL_ENV === 'production') {
          // La sesión y la membresía determinan el alcance, incluso en solicitudes directas.
          if (route !== 'workspace') throw new SaleError(403, 'Sin acceso a informes del evento');
          result = await cashierWorkspace(db, event, actor);
        } else if (route === 'ledger') {
          if (!uuid.test(productId) || !uuid.test(accountId)) {
            throw new SaleError(400, 'productId y accountId deben ser UUID');
          }
          result = await loadLedger(db, String(event.id), productId, accountId);
        } else {
          result = await loadCatalog(db, event, actor, route === 'catalog');
          if (route === 'workspace') Object.assign(result, await loadWorkspace(db, String(event.id), actor));
        }
        await db.query('COMMIT');
        inTransaction = false;
        reply(200, result);
      } catch (error) {
        if (inTransaction) {
          try { await db.query('ROLLBACK'); }
          catch { releaseError = new Error('No se pudo cerrar la consulta del evento'); }
        }
        throw error;
      } finally {
        db.release(releaseError);
      }
    } catch (error) {
      if (error instanceof SaleError) return reply(error.status, { error: error.message });
      if (!response.headersSent) reply(500, { error: 'No se pudo procesar la consulta' });
      onError?.(error);
    }
  };
}
