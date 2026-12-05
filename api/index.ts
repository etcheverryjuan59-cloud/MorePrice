import { createApplicationHandler, tokenFrom } from '../backend/auth-http.ts';
import { applicationPool } from '../backend/runtime.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';

let handler: ReturnType<typeof createApplicationHandler>;
export default async function api(req: IncomingMessage, res: ServerResponse) {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = url.searchParams.get('__mp_route');
    if (url.pathname.startsWith('/api/') && route) {
      url.searchParams.delete('__mp_route');
      req.url = '/' + route + url.search;
    }
    const path = req.url?.split('?', 1)[0];
    if (req.method === 'GET' && (path === '/events' || path?.startsWith('/events/')) && !tokenFrom(req)) {
      res.writeHead(401, {'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Autenticación requerida'}));
      return;
    }
    handler ??= createApplicationHandler({
      pool: applicationPool(),
      origin: process.env.MORE_PRICE_ORIGIN ?? 'https://' + process.env.VERCEL_URL,
      onError: error => console.error('MORE PRICE', (error as Error).name)
    });
    await handler(req,res);
  } catch {
    if (!res.headersSent) res.writeHead(503, {'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'El servicio de datos no está disponible'}));
  }
}

