import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const profile = await mkdtemp(join(tmpdir(), 'mp-chrome-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
  '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
let socket;
async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error('No se alcanzó el estado esperado');
}
try {
  const port = await waitFor(async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; }
    catch { return null; }
  });
  const [page] = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const pending = new Map();
  const browserErrors = [];
  socket.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') browserErrors.push(msg.params.exceptionDetails.text);
    if (!pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  });
  let id = 0;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width:1280, height:850, deviceScaleFactor:1, mobile:false });
  await call('Page.navigate', { url: new URL('./demo/more-price-prototipo.html#venta', import.meta.url).href });
  await waitFor(() => evaluate("Boolean(document.querySelector('.prod[data-add=gin]'))"));
  await evaluate("document.querySelector('.prod[data-add=gin]').click(); document.querySelector('.prod[data-add=gin]').click(); document.querySelector('[data-go]').click()");
  assert.match(await evaluate("document.querySelector('[role=status]').textContent"), /confirmada por \$ 560/);
  assert.match(await evaluate("document.querySelector('.prod[data-add=gin]').textContent"), /22 disponibles/);
  await evaluate("location.hash='trazabilidad'");
  await waitFor(() => evaluate("document.body.innerText.includes('Historial coherente.')"));
  await call('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:false });
  assert.equal(await evaluate('document.documentElement.scrollWidth <= 390'), true);
  assert.deepEqual(browserErrors, []);
  console.log('OK: Chrome, cobro simulado UYU 560, 24 → 22, historial coherente y vista de 390 px sin desborde');
} finally {
  socket?.close();
  chrome.kill();
}
