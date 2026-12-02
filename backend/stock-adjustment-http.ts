import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, decimal, units, uuid, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

// Ajuste de stock: operación propia y auditable. Puede sumar o restar unidades, siempre con motivo.
// Solo administradores del evento. Nunca deja el stock en negativo (se comprueba antes de escribir
// y la base lo impide con inventory_states_quantity_nonnegative desde v0.5).

// Acepta "+3", "3", "-2,5" o "-2.500". Devuelve el valor con signo en decimal de 3 cifras.
function signedDelta(raw: unknown): { negative: boolean; amount: bigint; text: string } {
  if (typeof raw !== 'string') throw new SaleError(400, 'Indicá una variación en unidades');
  let v = raw.trim().replace(',', '.');
  const negative = v.startsWith('-');
  if (negative || v.startsWith('+')) v = v.slice(1);
  if (!v) throw new SaleError(400, 'Indicá una variación en unidades');
  const amount = units(v, 3);
  if (amount === 0n) throw new SaleError(400, 'La variación no puede ser cero');
  const magnitude = decimal(amount, 3);
  return { negative, amount, text: (negative ? '-' : '') + magnitude };
}

async function adjustStock(pool: DatabasePool, actor: string, event: string, key: string, body: Record<string, unknown>) {
  if (typeof body.productId !== 'string') throw new SaleError(400, 'Indicá el producto');
  const product = uuid(body.productId);
  const delta = signedDelta(body.delta);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.includes('\0')) throw new SaleError(400, 'El ajuste requiere un motivo');
  if ([...reason].length > 200) throw new SaleError(400, 'El motivo no puede superar 200 caracteres');

  const fingerprint = createHash('sha256')
    .update(JSON.stringify(['stock-adjustment-v1', event, actor, product, delta.text, reason])).digest();
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const permission = await db.query(`
      SELECT e.status FROM more_price.event_users eu
      JOIN more_price.users u ON eu.user_id=u.id JOIN more_price.events e ON e.id=eu.event_id
      WHERE eu.event_id=$1 AND eu.user_id=$2 AND eu.role='ADMIN' AND u.status='ACTIVE'
      FOR SHARE OF eu,u,e`, [event, actor]);
    if (!permission.rows.length) throw new SaleError(403, 'Se requiere administración del evento');

    const reserved = await db.query(`
      INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,request_fingerprint,reason)
      VALUES ($1,$2,'STOCK_ADJUSTMENT','CONFIRMED',$3,$4,$5)
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`, [event, actor, key, fingerprint, reason]);

    if (reserved.rows.length) {
      if (permission.rows[0].status === 'CLOSED' || permission.rows[0].status === 'CANCELLED') {
        throw new SaleError(409, 'Este evento ya no admite ajustes de inventario');
      }
      const catalog = await db.query(`
        SELECT 1 FROM more_price.event_products ep JOIN more_price.products p ON p.id=ep.product_id
        WHERE ep.event_id=$1 AND ep.product_id=$2 AND ep.status='ACTIVE' AND p.status='ACTIVE'
        FOR SHARE OF p,ep`, [event, product]);
      if (!catalog.rows.length) throw new SaleError(404, 'Producto activo no encontrado en el evento');

      await db.query(`
        INSERT INTO more_price.inventory_states (event_id,product_id) VALUES ($1,$2)
        ON CONFLICT (event_id,product_id) DO NOTHING`, [event, product]);
      const state = (await db.query(`
        SELECT quantity, version, last_movement_id FROM more_price.inventory_states
        WHERE event_id=$1 AND product_id=$2 FOR UPDATE`, [event, product])).rows[0];

      // Comprobación previa: el resultado no puede ser negativo
      const beforeUnits = units(String(state.quantity), 3);
      const afterUnits = delta.negative ? beforeUnits - delta.amount : beforeUnits + delta.amount;
      if (afterUnits < 0n) throw new SaleError(409, 'El ajuste dejaría el stock negativo');

      const movement = await db.query(`
        INSERT INTO more_price.inventory_movements
          (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,
           sequence,previous_movement_id,effective_at,reason)
        SELECT $1,$2,$3,$4,'STOCK_ADJUSTMENT',$5::numeric,$6::numeric,$6::numeric+$5::numeric,
               $7::bigint+1,$8,now(),$9
        WHERE $6::numeric+$5::numeric >= 0 AND $6::numeric+$5::numeric < 1000000000000000
        RETURNING id,quantity_before,quantity_after,quantity_delta,sequence`, [reserved.rows[0].id, event, product, actor,
        delta.text, state.quantity, state.version, state.last_movement_id, reason]);
      if (!movement.rows.length) throw new SaleError(409, 'El ajuste dejaría el stock fuera de rango');
      const latest = movement.rows[0];
      await db.query(`
        UPDATE more_price.inventory_states SET quantity=$3,version=$4,last_movement_id=$5
        WHERE event_id=$1 AND product_id=$2`, [event, product, latest.quantity_after, latest.sequence, latest.id]);
    }
    const result = await db.query(`
      SELECT o.id AS "operationId", m.id AS "movementId", m.product_id AS "productId",
             m.quantity_before AS "quantityBefore", m.quantity_after AS "quantityAfter", m.quantity_delta AS "quantityDelta"
      FROM more_price.operations o JOIN more_price.inventory_movements m ON m.operation_id=o.id
      WHERE o.event_id=$1 AND o.user_id=$2 AND o.idempotency_key=$3 AND o.request_fingerprint=$4
        AND o.type='STOCK_ADJUSTMENT' AND o.status='CONFIRMED'`, [event, actor, key, fingerprint]);
    if (result.rows.length !== 1) throw new SaleError(409, 'La clave ya está asociada a otra operación');
    await db.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir el ajuste'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createStockAdjustmentHandler(options: {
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
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const event = uuid((request.url ?? '').split('/')[2]);
      const adjustment = await adjustStock(options.pool, actor, event, keys[0], await readBody(request));
      reply(response, 200, adjustment);
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, { error: error.message });
      } else {
        reply(response, 500, { error: 'No se pudo registrar el ajuste' });
        options.onError?.(error);
      }
    }
  };
}
