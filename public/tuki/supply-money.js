// Los importes de compra y los pagos se calculan en centésimos.
export function simple(value,digits){
  const raw=String(value??'').trim().replace(',','.');
  if(!/^\d{1,14}(\.\d+)?$/.test(raw)||!Number(raw))return '';
  const [a,b='']=raw.split('.');
  const tail=b.replace(/0+$/,'');
  if(tail.length>digits)return '';
  return String(BigInt(a))+(tail?'.'+tail:'');
}
export function scaled(value,digits=2){
  const [whole,part='']=String(value).split('.');
  if(part.length>digits)throw Error('Demasiados decimales.');
  return BigInt(whole+part.padEnd(digits,'0'));
}
export function amount(cents){
  if(cents<0n)return '−'+amount(-cents);
  return 'UYU '+(cents/100n).toLocaleString('es-UY')+','+String(cents%100n).padStart(2,'0');
}
