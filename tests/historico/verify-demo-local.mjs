import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('./demo/more-price-prototipo.html', import.meta.url), 'utf8');
const nodes = new Map();
const listeners = new Map();
const location = { hash:'#venta', search:'' };
const node = id => {
  if (!nodes.has(id)) nodes.set(id, { classList:{toggle(){}}, style:{}, dataset:{} });
  return nodes.get(id);
};
runInNewContext(html.split('<script>')[1].split('</script>')[0], {
  location, URLSearchParams, document: {
    getElementById:node, querySelectorAll:()=>[], querySelector:()=>null,
    addEventListener:(event,handler)=>listeners.set(event,handler),
  },
  addEventListener:(event,handler)=>listeners.set(event,handler),
});
const click = dataset => listeners.get('click')({target:{closest:()=>({dataset})}});
click({add:'gin'});
click({add:'gin'});
assert.match(node('view').innerHTML,/Cobrar \$ 560/);
click({go:''});
assert.match(node('view').innerHTML,/confirmada por \$ 560/);
assert.match(node('view').innerHTML,/22 disponibles/);
location.hash='#trazabilidad';
listeners.get('hashchange')();
assert.match(node('view').innerHTML,/Historial coherente/);
assert.match(node('view').innerHTML,/24 → 22/);
console.log('OK: demo offline, UYU 560, stock 24 → 22, historial coherente');
