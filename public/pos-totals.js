// Price includes VAT. Four-decimal integer arithmetic matches cash-sale.ts.
const decimal = n => `${n / 10000n}.${String(n % 10000n).padStart(4, '0')}`;
export function posTotals(products, cart) {
  let gross = 0n, net = 0n;
  const taxes = new Map();
  for (const [id, quantity] of cart) {
    const p = products.find(p => p.id === id);
    if (!p || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Revisá los productos del pedido');
    if (!/^\d+(\.\d{1,4})?$/.test(String(p.price))) throw new Error('Precio inválido');
    const [whole, fraction = ''] = String(p.price).split('.');
    const line = (BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'))) * BigInt(quantity);
    const rate = Number(p.taxRate);
    if (p.taxRate == null || ![0, 10, 22].includes(rate)) throw new Error('Tasa de IVA no disponible');
    const divisor = BigInt(100 + rate);
    const base = (line * 100n + divisor / 2n) / divisor;
    gross += line; net += base;
    taxes.set(rate, (taxes.get(rate) || 0n) + line - base);
  }
  return {total:decimal(gross), net:decimal(net), tax:decimal(gross-net),
    taxes:[...taxes].sort(([a],[b])=>a-b).map(([rate,amount])=>({rate,amount:decimal(amount)}))};
}
