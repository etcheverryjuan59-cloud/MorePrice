import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { confirmCashSale, SaleError, type CashSale, type DatabasePool } from './cash-sale.ts';

export interface SalesHttpOptions {
  pool: DatabasePool;
  // Verify the credential and return the internal UUID of the authenticated user.
  authenticate(authorization: string): Promise<string | null>;
  authenticateRequest?(request: IncomingMessage): Promise<string | null>;
  onError?(error: unknown): void;
}

const maxBodyBytes = 32 * 1024;

function reply(response: ServerResponse, status: number, body: object) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readSale(request: IncomingMessage, eventId: string, idempotencyKey: string): Promise<CashSale> {
  const mediaType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new SaleError(415, 'Se requiere application/json');
  if (Number(request.headers['content-length']) > maxBodyBytes) {
    throw new SaleError(413, 'El pedido supera el tamaño permitido');
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > maxBodyBytes) throw new SaleError(413, 'El pedido supera el tamaño permitido');
    chunks.push(bytes);
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new SaleError(400, 'JSON inválido');
  }

  if (!isRecord(body) || typeof body.accountId !== 'string' ||
      typeof body.amount !== 'string' || typeof body.currency !== 'string' ||
      !Array.isArray(body.items)) {
    throw new SaleError(400, 'Datos de venta inválidos');
  }
  const items = body.items.map((item: unknown) => {
    if (!isRecord(item) || typeof item.productId !== 'string' || typeof item.quantity !== 'string') {
      throw new SaleError(400, 'Ítem de venta inválido');
    }
    return { productId: item.productId, quantity: item.quantity };
  });
  if (body.testCustomer !== undefined && typeof body.testCustomer !== 'string') throw new SaleError(400,'Cliente inválido');
  if (body.shiftId !== undefined && typeof body.shiftId !== 'string') throw new SaleError(400,'Turno inválido');
  return { eventId, idempotencyKey, accountId: body.accountId, amount: body.amount, testCustomer:body.testCustomer,shiftId:body.shiftId,
    currency: body.currency, items };
}

export function createSalesHandler({ pool, authenticate, authenticateRequest, onError }: SalesHttpOptions) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const path = request.url?.split('?', 1)[0];
      const match = path?.match(/^\/events\/([0-9a-f-]{36})\/sales\/cash$/i);
      if (!match) {
        reply(response, 404, { error: 'Ruta inexistente' });
        return;
      }
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        reply(response, 405, { error: 'Método no permitido' });
        return;
      }
      const authorization = request.headers.authorization;
      const actor = authenticateRequest ? await authenticateRequest(request) : authorization ? await authenticate(authorization) : null;
      if (!actor) {
        if (!authenticateRequest) response.setHeader('WWW-Authenticate', 'Bearer');
        reply(response, 401, { error: 'Autenticación requerida' });
        return;
      }
      const key = request.headersDistinct['idempotency-key'];
      if (key?.length !== 1 || !key[0].trim() || key[0].includes(',')) {
        throw new SaleError(400, 'Se requiere una única cabecera Idempotency-Key');
      }
      const sale = await readSale(request, match[1], key[0]);
      reply(response, 200, await confirmCashSale(pool, actor, sale));
    } catch (error) {
      if (error instanceof SaleError) {
        if (error.status === 413) response.setHeader('Connection', 'close');
        reply(response, error.status, { error: error.message });
      } else {
        reply(response, 500, { error: 'No se pudo procesar la venta' });
        onError?.(error);
      }
    }
  };
}

export function createSalesServer(options: SalesHttpOptions) {
  return createServer(createSalesHandler(options));
}
