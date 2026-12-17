import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { applicationPool } from './runtime.mjs';
import { createApplicationHandler } from './auth-http.ts';

const port = Number(process.env.PORT ?? 8791);
const origin = process.env.MORE_PRICE_ORIGIN || 'http://127.0.0.1:' + port;
const pool = applicationPool();
const api = createApplicationHandler({pool,origin,allowLoopbackHttp:true,onError:console.error});
const types = {html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp',jpg:'image/jpeg',png:'image/png',woff2:'font/woff2'};
const assets = new Set(['login-design.css','pool/font/noto-latin.woff2','import.js','pos-totals.js','pool.css','pool.js','index.html','ui.css','app.js','views.js','icons.js','stock-alerts.js','firebase-client.json','bar-productos.webp']);
types.xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
assets.add('tuki/assets/Catalogo-Bebidas.xlsx');
assets.add('tuki/assets/Reposicion-Bebidas.xlsx');
const server = createServer(async (req,res) => {
  const path = new URL(req.url,origin).pathname;
  if (req.method === 'GET' && path === '/ready') {
    // Check the same pool and schema that serve the browser, including on an empty database.
    try {
      await pool.query('SELECT 1 FROM more_price.events LIMIT 1');
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end('{"ready":true}');
    } catch {
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'}).end('{"ready":false}');
    }
    return;
  }
  const name = path === '/' || path === '/app' ? 'index.html' : path.slice(1);
  if (req.method !== 'GET' || (!assets.has(name) && !/^tuki\/(?:assets\/)?[a-zA-Z0-9.-]+\.(?:html|js|css|jpg|woff2)$/.test(name) && !/^pool\/(branding|productos|alertas|pagos)\/[a-z-]+\.png$/.test(name))) return api(req,res);
  try {
    const data = await readFile(new URL('../public/' + name,import.meta.url));
    res.writeHead(200,{'Content-Type':types[name.split('.').pop()],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
server.listen(port,'127.0.0.1',() => console.log('MORE PRICE · ' + origin + '/app'));
process.once('SIGTERM',() => server.close(() => pool.end()));

