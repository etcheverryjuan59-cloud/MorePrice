import {esc,href,personLabel} from '../views.js';
import {scaled} from './supply-money.js';

export const units=x=>scaled(x,4);
export function decimal(value){
  if(value<0n)return '-'+decimal(-value);
  return String(value/10000n)+'.'+String(value%10000n).padStart(4,'0');
}
export function cashText(raw){
  const value=typeof raw==='bigint'?raw:units(raw);
  if(value<0n)return '−'+cashText(-value);
  const digits=String(value%10000n).padStart(4,'0');
  return 'UYU '+(value/10000n).toLocaleString('es-UY')+','+digits.slice(0,2)+digits.slice(2).replace(/0+$/,'');
}
export function shifts(w,accountId){
  const history=w.operations.filter(o=>o.shift?.accountId===accountId&&(!w.cashier||o.mine));
  const closes=new Map(history.filter(o=>o.type==='CASH_CLOSE').map(o=>[o.shift.shiftId,o]));
  const openings=history.filter(o=>o.type==='CASH_OPEN');
  return (w.cashier?openings.slice(0,1):openings).map(open=>({open,close:closes.get(open.id)}));
}
export function shiftOperator(w,op){
  return w.drinks?.live?personLabel(op.operator,op.operatorId):op.operator;
}
const current=(w,id)=>shifts(w,id).find(item=>!item.close)?.open;
export function shiftBody(w,accountId){
  if(!w.drinks?.shifts)return {};
  const active=current(w,accountId);
  return active?.mine?{shiftId:active.id}:{};
}
export function shiftWarning(s,accountId){
  if(!s.w.drinks?.shifts)return '';
  const active=current(s.w,accountId);
  if(active?.mine)return '';
  const busy=s.w.cashier&&s.w.accounts.some(a=>a.id===accountId&&a.busy);
  const message=busy?'Caja ocupada. Esperá a que se libere para abrir tu turno.':
    active?'Turno de '+esc(shiftOperator(s.w,active))+'. Esperá el cierre para abrir el tuyo.':
    'Necesitás un turno propio para operar en efectivo.';
  return `<div class="cash-warning">${message}
    <a class="btn" href="${esc(href(s,'caja'))}">Ir a Caja</a></div>`;
}

// Cada cuenta tiene su propia secuencia contable. Los ajustes de apertura y
// arqueo se excluyen del subtotal operativo y las horas no delimitan el turno.
export function shiftReport(w,{open,close}){
  const account=w.accounts.find(a=>a.id===open.shift.accountId);
  const start=BigInt(open.shift.versionAfter),end=BigInt(close?.shift.versionBefore??account.version);
  const movements=[];
  const sums={sales:0n,refunds:0n,income:0n,purchases:0n,supplierPayments:0n,withdrawals:0n,other:0n};
  for(const op of w.operations)for(const m of op.cash??[]){
    if(w.cashier&&(!op.mine||op.type!=='SALE'))continue;
    if(m.id!==account.id||BigInt(m.sequence)<=start||BigInt(m.sequence)>end)continue;
    const delta=units(m.delta);
    if(op.type==='SALE')sums.sales+=delta;
    else if(op.type==='SALE_RETURN'||op.type==='SALE_VOID')sums.refunds-=delta;
    else if(op.type==='PURCHASE')sums.purchases-=delta;
    else if(op.type==='SUPPLIER_PAYMENT')sums.supplierPayments-=delta;
    else if(op.type==='CASH_IN')sums.income+=delta;
    else if(op.type==='CASH_OUT')sums.withdrawals-=delta;
    else sums.other+=delta;
    movements.push({id:op.id,at:op.at,sequence:m.sequence,reason:op.reason||op.type,operator:shiftOperator(w,op),
      delta:m.delta,balance:m.after,before:m.before});
  }
  movements.sort((a,b)=>Number(BigInt(a.sequence)-BigInt(b.sequence)));
  let running=units(open.shift.after);
  let version=start;
  for(const m of movements){
    if(BigInt(m.sequence)!==++version||units(m.before)!==running||units(m.balance)!==running+units(m.delta)){
      throw Error('Revisá el historial. Hay un movimiento sin conciliar.');
    }
    running+=units(m.delta);
  }
  const expected=close?.shift.before??account.balance;
  if(version!==end||running!==units(expected)||close&&units(close.shift.after)-running!==units(close.shift.difference)){
    throw Error('Los importes del turno no coinciden con el saldo de caja. Actualizá antes de continuar.');
  }
  return {event:w.event.name,account:account.name,currency:account.currency,shiftId:open.id,openedAt:open.at,
    closedAt:close?.at,openedBy:shiftOperator(w,open),closedBy:close&&shiftOperator(w,close),opening:open.shift.after,
    ...Object.fromEntries(Object.entries(sums).map(([k,v])=>[k,decimal(v)])),
    expected,counted:close?.shift.after,difference:close?.shift.difference,reason:close?.shift.reason||'',
    denominations:close?.shift.denominations,movements};
}
