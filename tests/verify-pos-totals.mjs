import assert from 'node:assert/strict';
import {posTotals} from '../public/pos-totals.js';
const products=[{id:'a',price:'122',taxRate:'22.00'},{id:'b',price:'110',taxRate:'10'},{id:'c',price:'50',taxRate:'0'}];
assert.deepEqual(posTotals(products,new Map([['a',1],['b',1],['c',1]])),{
 total:'282.0000',net:'250.0000',tax:'32.0000',taxes:[{rate:0,amount:'0.0000'},{rate:10,amount:'10.0000'},{rate:22,amount:'22.0000'}]});
assert.equal(posTotals([{id:'a',price:'0.0001',taxRate:22}],new Map([['a',3]])).total,'0.0003');
assert.equal(posTotals([{id:'a',price:'999999999999.9999',taxRate:22}],new Map([['a',3]])).total,'2999999999999.9997');
assert.throws(()=>posTotals(products,new Map([['missing',1]])));
assert.throws(()=>posTotals([{id:'a',price:'1'}],new Map([['a',1]])));
console.log('OK: IVA incluido mixto, exento, precisión y catálogo inválido');
