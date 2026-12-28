import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SaleError, decimal, units, uuid, type DatabaseClient, type DatabasePool } from './cash-sale.ts';
import { readBody, reply } from './http-json.ts';

const labels = { OPEN: 'Apertura de caja', IN: 'Ingreso de caja', OUT: 'Retiro de caja', CLOSE: 'Cierre de caja' };
const faces = new Set(['1','2','5','10','20','50','100','200','500','1000','2000']);
const maxVersion = 9223372036854775807n;

// La revisión sirve para detectar una caja desactualizada. El permiso y la
// pertenencia del turno se verifican por separado con la sesión autenticada.
export function cashierRevision(event: string, actor: string, account: string, version: string, boundaryId: string | null) {
  return createHash('sha256').update(JSON.stringify([
    'cashier-revision-v1', event, actor, account, version, boundaryId,
  ])).digest('base64url');
}

function shiftResult(cashier: boolean, operationId: unknown, notes: Record<string, unknown>) {
  if (cashier) return {operationId, shiftId: notes.shiftId, after: notes.after};
  return {operationId, ...notes};
}

function signed(value: bigint) {
  return value < 0n ? '-' + decimal(-value, 4) : decimal(value, 4);
}

function countCash(input: unknown, amount: bigint) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new SaleError(400, 'Revisá el recuento de billetes y monedas');
  }
  const counts: Record<string, number> = {};
  let sum = 0n;
  for (const [face, count] of Object.entries(input)) {
    if (!faces.has(face) || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new SaleError(400, 'Usá denominaciones en UYU y cantidades enteras no negativas');
    }
    counts[face] = count;
    sum += BigInt(face) * BigInt(count) * 10000n;
  }
  if (sum !== amount) throw new SaleError(400, 'El recuento no coincide con el efectivo informado');
  return counts;
}

function parseShift(body: Record<string, unknown>) {
  const {action, accountId, shiftId, previousCloseId, version, revision, amount, reason, denominations} = body;
  if (action !== 'OPEN' && action !== 'IN' && action !== 'OUT' && action !== 'CLOSE') {
    throw new SaleError(400, 'Acción de caja inválida');
  }
  if (typeof accountId !== 'string' || typeof amount !== 'string') throw new SaleError(400, 'Indicá la caja y el importe');
  if (revision !== undefined) {
    if (typeof revision !== 'string' || !/^[\w-]{43}$/.test(revision) ||
        version !== undefined || previousCloseId !== undefined) {
      throw new SaleError(400, 'Revisión de caja inválida');
    }
  } else if (typeof version !== 'string' || !/^(0|[1-9]\d{0,18})$/.test(version) || BigInt(version) > maxVersion) {
    throw new SaleError(400, 'Versión de caja inválida');
  }
  if (action === 'OPEN') {
    if (shiftId != null || (previousCloseId != null && typeof previousCloseId !== 'string')) {
      throw new SaleError(400, 'Referencia de apertura inválida');
    }
  } else if (typeof shiftId !== 'string' || previousCloseId != null) {
    throw new SaleError(400, 'Indicá el turno abierto');
  }
  const value = units(amount, 4);
  if (reason !== undefined && typeof reason !== 'string') throw new SaleError(400, 'Motivo inválido');
  const text = (reason ?? '').trim().normalize('NFC');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\p{Cs}]/u.test(text) || [...text].length > 500) {
    throw new SaleError(400, 'Revisá el motivo de la operación. Máximo 500 caracteres');
  }
  if ((action === 'IN' || action === 'OUT') && (!value || !text)) {
    throw new SaleError(400, 'Indicá un importe positivo y el motivo del movimiento');
  }
  if (denominations !== undefined && action !== 'CLOSE') throw new SaleError(400, 'El recuento corresponde al cierre');
  return {
    action, accountId: uuid(accountId), shiftId: shiftId == null ? null : uuid(shiftId),
    previousCloseId: previousCloseId == null ? null : uuid(previousCloseId),
    version, revision, amount: decimal(value, 4), reason: text,
    denominations: denominations === undefined ? undefined : countCash(denominations, value),
  } as const;
}

// Leer la última apertura o cierre DESPUÉS del bloqueo de financial_states, en una
// sentencia propia. También los límites del turno sin movimiento quedan visibles.
async function boundary(db: DatabaseClient, event: string, account: string) {
  const {rows: [last]} = await db.query(`
    SELECT id,type,user_id FROM more_price.operations
    WHERE event_id=$1 AND status='CONFIRMED' AND type IN ('CASH_OPEN','CASH_CLOSE')
      AND CASE WHEN notes IS JSON OBJECT THEN notes::jsonb->>'accountId' END=$2
    ORDER BY effective_at DESC,id DESC LIMIT 1`, [event, account]);
  return last;
}

function requireOpen(last: Record<string, unknown> | undefined, actor: string, shiftId?: string | null) {
  if (last?.type !== 'CASH_OPEN') throw new SaleError(409, 'Abrí un turno de caja para operar en efectivo');
  if (last.user_id !== actor) throw new SaleError(409, 'El turno abierto pertenece a otro cajero');
  if (last.id !== shiftId) throw new SaleError(409, 'Cambió el turno de caja. Actualizá antes de continuar');
}

// Una venta reserva la operación antes de bloquear caja y un cierre hace lo inverso.
// Serializar solo claves idénticas evita interbloqueos si la misma clave llega a rutas distintas.
export async function lockCashRequest(db: DatabaseClient, event: string, key: string) {
  if (event === process.env.TUKI_SHIFT_EVENT) {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [event, key]);
  }
}

export async function assertCashShift(
  db: DatabaseClient, event: string, account: string, actor: string, shiftId?: string,
) {
  if (event !== process.env.TUKI_SHIFT_EVENT) return;
  requireOpen(await boundary(db, event, account), actor, shiftId);
}

async function recordShift(
  pool: DatabasePool, event: string, actor: string, key: string, data: ReturnType<typeof parseShift>,
) {
  const {action, accountId, amount, reason, denominations} = data;
  const type = 'CASH_' + action;
  const fingerprint = createHash('sha256').update(JSON.stringify(['cash-shift-v1', event, actor, data])).digest();
  const trial = process.env.VERCEL_ENV === 'preview' && process.env.TUKI_PREVIEW_TRIAL_EVENT === event;
  // El cajero de producción puede contar su caja. Los ingresos y retiros
  // manuales siguen requiriendo administración, aun dentro del turno propio.
  const allowCashier = process.env.VERCEL_ENV === 'production' && process.env.TUKI_SHIFT_EVENT === event
    && (action === 'OPEN' || action === 'CLOSE');
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const {rows: [permission]} = await db.query(`
      SELECT e.status,eu.role FROM more_price.event_users eu
      JOIN more_price.users u ON u.id=eu.user_id JOIN more_price.events e ON e.id=eu.event_id
      WHERE eu.event_id=$1 AND eu.user_id=$2 AND e.code='TUKI-BEBIDAS-V1' AND u.status='ACTIVE'
        AND (eu.role='ADMIN' OR ($3::boolean AND eu.role='OPERATOR'))
      FOR SHARE OF eu,u,e`, [event, actor, trial || allowCashier]);
    if (!permission) throw new SaleError(403, 'No tenés permiso para operar esta caja');
    const cashier = allowCashier && permission.role === 'OPERATOR';
    if (cashier !== (data.revision !== undefined)) {
      throw new SaleError(409, 'Actualizá la caja antes de continuar');
    }
    // El motivo se exige incluso si el fondo coincide con el cierre previo.
    // Así una validación fallida tampoco permite deducir el saldo anterior.
    if (cashier && action === 'OPEN' && !reason) {
      throw new SaleError(400, 'Indicá el origen del fondo inicial');
    }
    await lockCashRequest(db, event, key);

    const {rows: [cash]} = await db.query(`
      SELECT s.balance,s.version,s.last_movement_id,uuidv7() AS operation_id
      FROM more_price.financial_states s JOIN more_price.accounts a ON a.id=s.account_id AND a.event_id=s.event_id
      WHERE s.event_id=$1 AND s.account_id=$2 AND a.type='CASH' AND a.currency='UYU' AND a.status='ACTIVE'
      FOR UPDATE OF s FOR SHARE OF a`, [event, accountId]);
    // Una respuesta perdida se recupera aunque hayan avanzado el turno o la versión.
    const {rows: [prior]} = await db.query(`
      SELECT id,CASE WHEN user_id=$3 AND request_fingerprint=$4 AND type=$5 AND status='CONFIRMED'
                     THEN notes::jsonb END AS details
      FROM more_price.operations WHERE event_id=$1 AND idempotency_key=$2`,
      [event, key, actor, fingerprint, type]);
    if (prior) {
      if (!prior.details) throw new SaleError(409, 'La clave ya está asociada a otra operación');
      await db.query('COMMIT');
      return shiftResult(cashier, prior.id, prior.details as Record<string, unknown>);
    }
    if (permission.status !== 'ACTIVE' || !cash) throw new SaleError(409, 'La caja no está disponible en este evento');
    const version = String(cash.version);
    const last = await boundary(db, event, accountId);
    if (cashier) {
      const revision = cashierRevision(event, actor, accountId, version, last ? String(last.id) : null);
      if (data.revision !== revision) throw new SaleError(409, 'Cambió la caja. Actualizá antes de continuar');
    } else if (data.version !== version) {
      throw new SaleError(409, 'Cambió el saldo. Actualizá y revisá la caja');
    }
    if (action === 'OPEN') {
      if (last?.type === 'CASH_OPEN') throw new SaleError(409, 'Ya hay un turno abierto en esta caja');
      // Un ciclo sin diferencias ni movimientos conserva la versión contable.
      if (!cashier && (last?.id ?? null) !== data.previousCloseId) throw new SaleError(409, 'Cambió el último cierre. Actualizá la caja');
    } else {
      requireOpen(last, actor, data.shiftId);
    }

    const before = units(String(cash.balance), 4);
    const counted = units(amount, 4);
    const after = action === 'IN' ? before + counted : action === 'OUT' ? before - counted : counted;
    if (after < 0n) throw new SaleError(409, 'Saldo insuficiente en caja para este retiro');
    if (after >= 10n ** 18n) throw new SaleError(409, 'El saldo resultante supera el máximo permitido');
    const delta = after - before;
    const difference = action === 'OPEN' || action === 'CLOSE' ? delta : 0n;
    if (difference && !reason) throw new SaleError(400, 'Indicá el motivo de la diferencia de caja');
    const next = BigInt(version) + (delta ? 1n : 0n);
    if (next > maxVersion) throw new SaleError(409, 'La caja alcanzó su límite de movimientos');
    const operationId = String(cash.operation_id);
    const notes = {
      accountId, shiftId: data.shiftId ?? operationId, amount, before: decimal(before, 4), after: decimal(after, 4),
      difference: signed(difference), versionBefore: version, versionAfter: String(next), reason, denominations,
    };
    const description = labels[action] + (reason ? ' · ' + reason : '');
    const details = JSON.stringify(notes);
    // Usar la hora posterior al bloqueo y ordenar el límite aun si no cambió el saldo.
    const operation = await db.query(`
      INSERT INTO more_price.operations
        (id,event_id,user_id,type,status,idempotency_key,request_fingerprint,reason,notes,effective_at)
      SELECT $1,$2,$3,$4,'CONFIRMED',$5,$6,$7,$8,
             greatest(clock_timestamp(),max(effective_at)+interval '1 millisecond')
      FROM more_price.operations
      WHERE event_id=$2 AND (id=$9 OR id=(SELECT operation_id FROM more_price.financial_movements WHERE id=$10))
      ON CONFLICT (event_id,idempotency_key) DO NOTHING RETURNING id`,
      [operationId, event, actor, type, key, fingerprint, description, details, last?.id ?? null, cash.last_movement_id]);
    if (!operation.rows.length) throw new SaleError(409, 'La clave ya está asociada a otra operación');

    if (delta) {
      const update = await db.query(`
        WITH movement AS (
          INSERT INTO more_price.financial_movements
            (operation_id,event_id,account_id,user_id,type,amount_delta,balance_before,balance_after,
             sequence,previous_movement_id,effective_at,reason)
          SELECT id,event_id,$2,user_id,type,$3,$4,$5,$6,$7,effective_at,reason
          FROM more_price.operations WHERE id=$1
          RETURNING id,event_id,account_id,balance_after,sequence
        )
        UPDATE more_price.financial_states s
        SET balance=m.balance_after,version=m.sequence,last_movement_id=m.id
        FROM movement m WHERE s.event_id=m.event_id AND s.account_id=m.account_id
        RETURNING s.account_id`,
        [operationId, accountId, signed(delta), notes.before, notes.after, notes.versionAfter, cash.last_movement_id]);
      if (update.rows.length !== 1) throw new SaleError(409, 'No se pudo actualizar el saldo de la caja');
    }
    await db.query(`
      INSERT INTO more_price.audit_log (event_id,actor_user_id,action,entity_type,entity_id,metadata,occurred_at)
      SELECT event_id,user_id,$2,'OPERATION',id,$3::jsonb,effective_at FROM more_price.operations WHERE id=$1`,
      [operationId, type + '_CONFIRMED', details]);
    await db.query('COMMIT');
    return shiftResult(cashier, operationId, notes);
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir el movimiento de caja'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

export function createCashShiftHandler(options: {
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
      const event = uuid((request.url ?? '').split('/')[2]);
      if (event !== process.env.TUKI_SHIFT_EVENT) throw new SaleError(403, 'Turnos no habilitados para este evento');
      const keys = request.headersDistinct['idempotency-key'];
      if (keys?.length !== 1 || !keys[0].trim() || keys[0].includes(',') || [...keys[0]].length > 150) {
        throw new SaleError(400, 'Se requiere una clave de idempotencia válida');
      }
      const data = parseShift(await readBody(request));
      reply(response, 200, await recordShift(options.pool, event, uuid(actor), keys[0], data));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, {error: error.message});
      } else {
        reply(response, 500, {error: 'No se pudo registrar el movimiento de caja'});
        options.onError?.(error);
      }
    }
  };
}
