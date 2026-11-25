import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('./demo/more-price-prototipo.html', import.meta.url), 'utf8');
const event = '00000000-0000-0000-0000-000000000001';
const product = '00000000-0000-0000-0000-000000000002';
const account = '00000000-0000-0000-0000-000000000003';
const nodes = new Map();
const listeners = new Map();
const sent = [];
let rejectFirst;
let stock = '10.000';
let newKeys = 0;
const node = id => {
  if (!nodes.has(id)) nodes.set(id, { classList:{toggle(){}}, style:{}, dataset:{} });
  return nodes.get(id);
};
const json = body => ({ok:true, status:200, json:async()=>body});
const fetch = async (path, options) => {
  if (path.endsWith('/catalog')) return json({
    event:{name:'Prueba',currency:'UYU',status:'ACTIVE',role:'OPERATOR'},
    products:[{id:product,name:'Agua',price:'0.1001',quantity:stock}],
    accounts:[{id:account,name:'Caja',balance:'0.0000'}],
  });
  assert(path.endsWith('/sales/cash'));
  sent.push(options);
  if (sent.length === 1) return new Promise((resolve, reject) => { rejectFirst = reject; });
  stock = '7.000';
  return json({operationId:event,total:'0.3003'});
};
runInNewContext(html.split('<script>')[1].split('</script>')[0], {
  location:{hash:'#venta',search:'?evento='+event}, URLSearchParams, fetch,
  crypto:{randomUUID:()=>String(++newKeys)}, document:{
    getElementById:node,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener:(event,handler)=>listeners.set(event,handler),
  }, addEventListener:(event,handler)=>listeners.set(event,handler),
});
await setImmediate();
const click = dataset => listeners.get('click')({target:{closest:()=>({dataset})}});
for (let i=0;i<3;i++) click({add:product});
click({go:''});
assert.equal(JSON.parse(sent[0].body).amount,'0.3003');
assert.match(node('view').innerHTML,/class="prod"[^>]* disabled/);
assert.match(node('view').innerHTML,/data-rem="[^"]+"[^>]* disabled/);
click({add:product});
click({rem:product});
click({go:''});
assert.equal(sent.length,1);
rejectFirst(new Error('Respuesta perdida'));
await setImmediate();
assert.match(node('view').innerHTML,/Reintentar cobro/);
click({add:product});
click({go:''});
await setImmediate();
assert.equal(sent.length,2);
assert.equal(sent[0].headers['idempotency-key'],sent[1].headers['idempotency-key']);
assert.equal(sent[0].body,sent[1].body);
assert.equal(newKeys,1);
assert.match(node('view').innerHTML,/7 disponibles/);
console.log('OK: importe 0.3003 exacto, carrito protegido y reintento con el mismo cuerpo y clave');
