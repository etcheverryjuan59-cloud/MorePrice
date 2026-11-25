import { createLocalPool } from './local-pool.mjs';
import { spawn } from 'node:child_process';
import { createApplicationServer } from './auth-http.ts';

// Arranque local para la demo conectada. La contraseña de PostgreSQL llega por variable de entorno, nunca por archivo.
const origin = process.env.MORE_PRICE_ORIGIN;
if (!origin) throw new Error('Definí MORE_PRICE_ORIGIN con el origen HTTPS público, por ejemplo https://more-price.local');
const database = process.env.MORE_PRICE_DB ?? 'more_price_test';
const allowLoopbackHttp = process.env.MORE_PRICE_LOOPBACK_DEMO === '1';
if (allowLoopbackHttp && database !== 'more_price_test') throw new Error('La demo local requiere more_price_test');
const pool = createLocalPool({ database });
delete process.env.MORE_PRICE_TEST_PASSWORD;
try {
  const { rows: [state] } = await pool.query("SELECT current_database() AS name, to_regclass('more_price.sessions') AS sessions");
  if (state.name !== database || !state.sessions) throw new Error('Falta el esquema de autenticación de MORE PRICE');
} catch (error) {
  await pool.end();
  throw error;
}
const server = createApplicationServer({ pool, origin, allowLoopbackHttp, onError: console.error });
const port = Number(process.env.PORT ?? 8787);
server.on('error', async error => {
  console.error(error.message);
  await pool.end();
  process.exitCode = 1;
});
const shutdown = () => server.close(() => pool.end());
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
server.listen(port, '127.0.0.1', () => {
  console.log('MORE PRICE escuchando en http://127.0.0.1:' + port + ' (origen público ' + origin + ')');
  const event = process.env.MORE_PRICE_OPEN_DEMO_EVENT;
  if (allowLoopbackHttp && origin === 'http://127.0.0.1:' + port &&
      event && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(event)) {
    const url = origin + '/app?evento=' + event + '#venta';
    console.log('DEMO_LISTA=' + url);
    if (process.platform === 'win32') {
      const browser = spawn('explorer.exe', [url], { stdio: 'ignore', windowsHide: true });
      browser.on('error', () => console.log('Abrí manualmente el enlace de la demo.'));
    }
  }
});
