import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';

const here = import.meta.dirname;
const { classifyImport, normalizeQuantity, mapImportTable } = await import(pathToFileURL(join(here, 'import-engine.ts')));

// 1) Normalización de cantidades (formatos regionales y decimales)
const q = [
  ['10', '10'], ['1,5', '1.500'], ['1.234,5', '1234.500'], ['1234.5', '1234.500'],
  ['0,250', '0.250'], [' 7 ', '7'], [3, '3'], ['007', '7'],
];
for (const [raw, expected] of q) assert.equal(normalizeQuantity(raw), expected, `normalize ${raw}`);
for (const bad of ['', 'abc', '1,2,3', '-5', '1.2345', '1e3', null, undefined, NaN]) {
  assert.equal(normalizeQuantity(bad), null, `debe rechazar ${String(bad)}`);
}

// Catálogo de prueba
const catalog = new Map([
  ['AGUA-500', { productId: 'p1', name: 'Agua mineral 500ml', status: 'ACTIVE', inEvent: true, eventStatus: 'ACTIVE' }],
  ['COLA-1L', { productId: 'p2', name: 'Gaseosa cola 1L', status: 'ACTIVE', inEvent: false }],
  ['VIEJO-1', { productId: 'p3', name: 'Producto viejo', status: 'INACTIVE', inEvent: true, eventStatus: 'ACTIVE' }],
  ['PAUSADO-1', { productId: 'p4', name: 'Producto pausado', status: 'ACTIVE', inEvent: true, eventStatus: 'INACTIVE' }],
]);
const lookup = sku => catalog.get(sku);

const rows = [
  { row: 2, sku: 'agua-500', name: 'Agua mineral 500ml', quantity: '10' },          // observado: SKU repetido en el archivo
  { row: 3, sku: 'AGUA-500', name: '', quantity: '2,5' },                           // observado: SKU repetido en el archivo
  { row: 4, sku: 'COLA-1L', name: 'Gaseosa cola 1L', quantity: '4' },               // observado: no asignado al evento
  { row: 5, sku: 'NUEVO-9', name: '', quantity: '3' },                              // rechazado: producto nuevo sin descripción
  { row: 6, sku: 'NUEVO-10', name: 'Producto nuevo', quantity: '3' },               // observado: no existe en catálogo
  { row: 7, sku: '', name: 'Sin código', quantity: '1' },                           // rechazado: SKU vacío
  { row: 8, sku: 'VIEJO-1', name: '', quantity: '1' },                              // rechazado: producto inactivo
  { row: 9, sku: 'PAUSADO-1', name: '', quantity: '1' },                            // rechazado: inactivo en evento
  { row: 10, sku: 'AGUA-500', name: 'Agua', quantity: '0' },                        // rechazado: cantidad cero
  { row: 11, sku: 'AGUA-500', name: 'Agua mineral 500ml', quantity: '1.2345' },     // rechazado: más de 3 decimales
  { row: 12, sku: 'COLA-1L', name: 'Cola', quantity: '-2' },                        // rechazado: negativa
];

const preview = classifyImport(rows, lookup);
const codes = Object.fromEntries([...preview.importable, ...preview.observed, ...preview.rejected].map(r => [r.row, r.codes]));
const where = row => [...preview.importable, ...preview.observed, ...preview.rejected].find(r => r.row === row);

// Las filas 2, 3, 10 y 11 comparten SKU: ninguna puede importarse automáticamente.
assert.equal(where(2).codes.includes('SKU_DUPLICADO_EN_ARCHIVO'), true, 'SKU duplicado en archivo debe observarse');
assert.equal(preview.importable.length, 0, 'con SKU repetido nada debe importarse automáticamente');
assert.ok(codes[4].includes('PRODUCTO_NO_ASIGNADO_AL_EVENTO'), 'fila 4 debe tener PRODUCTO_NO_ASIGNADO_AL_EVENTO');
assert.ok(codes[5].includes('PRODUCTO_NUEVO_SIN_DESCRIPCION'), 'fila 5 debe tener PRODUCTO_NUEVO_SIN_DESCRIPCION');
assert.ok(codes[6].includes('PRODUCTO_NO_EXISTE_EN_CATALOGO'), 'fila 6 debe tener PRODUCTO_NO_EXISTE_EN_CATALOGO');
assert.ok(codes[7].includes('SKU_VACIO'), 'fila 7 debe tener SKU_VACIO');
assert.ok(codes[8].includes('PRODUCTO_INACTIVO'), 'fila 8 debe tener PRODUCTO_INACTIVO');
assert.ok(codes[9].includes('PRODUCTO_INACTIVO_EN_EVENTO'), 'fila 9 debe tener PRODUCTO_INACTIVO_EN_EVENTO');
assert.ok(codes[10].includes('CANTIDAD_NO_POSITIVA'), 'fila 10 debe tener CANTIDAD_NO_POSITIVA');
assert.ok(codes[11].includes('CANTIDAD_INVALIDA'), 'fila 11 debe tener CANTIDAD_INVALIDA');
assert.ok(codes[12].includes('CANTIDAD_NO_POSITIVA'), 'fila 12 debe tener CANTIDAD_NO_POSITIVA');
assert.equal(preview.summary.total, rows.length);
assert.equal(preview.summary.importable + preview.summary.observed + preview.summary.rejected, rows.length, 'cada fila queda en exactamente una categoría');

// 2) Importable limpio: un solo SKU válido, con descripción igual al catálogo
const clean = classifyImport([{ row: 2, sku: 'AGUA-500', name: 'agua mineral 500ml', quantity: '1.234,5' }], lookup);
assert.equal(clean.importable.length, 1);
assert.equal(clean.importable[0].quantity, '1234.500');
assert.equal(clean.summary.quantityTotal, '1234.500');
assert.equal(clean.summary.importable, 1);

// 3) Descripción distinta del catálogo => observado, nunca importable en silencio
const diff = classifyImport([{ row: 2, sku: 'AGUA-500', name: 'Agua con gas', quantity: '1' }], lookup);
assert.equal(diff.importable.length, 0);
assert.ok(diff.observed[0].codes.includes('DESCRIPCION_DIFERENTE_DEL_CATALOGO'));

// 4) Huella determinista: mismo contenido => misma huella; distinto contenido => distinta
const a = classifyImport([{ row: 2, sku: 'AGUA-500', name: '', quantity: '5' }], lookup);
const b = classifyImport([{ row: 9, sku: 'AGUA-500', name: '', quantity: '5' }], lookup);
const c = classifyImport([{ row: 2, sku: 'AGUA-500', name: '', quantity: '6' }], lookup);
assert.equal(a.batchFingerprint, b.batchFingerprint, 'el número de fila no altera la huella');
assert.notEqual(a.batchFingerprint, c.batchFingerprint);

// 5) Archivo vacío y todas rechazadas
assert.deepEqual(classifyImport([], lookup).summary, {total:0,importable:0,observed:0,rejected:0,quantityTotal:'0.000'});


// Regression: malformed grouping must never silently change stock.
for (const bad of ['1.23,5','1,23.5','1.2.3,4','1 2','1\t2']) {
  assert.equal(normalizeQuantity(bad), null);
}
assert.equal(normalizeQuantity('1,234.5'),'1234.500');
const equalQuantity = classifyImport([{row:2,sku:'AGUA-500',name:'',quantity:'5,000'}],lookup);
assert.equal(a.batchFingerprint,equalQuantity.batchFingerprint);
const price4 = classifyImport([{row:2,sku:'AGUA-500',name:'',quantity:'5',unitPrice:'100.1001'}],lookup);
assert.equal(price4.summary.importable,1);

const mapping={sku:'Código',quantity:'Unidades',name:'Descripción'};
const mapped=mapImportTable(['Código','Descripción','Unidades'],[['001','Agua',2.5],['AGUA-500','',3]],mapping);
assert.deepEqual(mapped[0],{row:2,sku:'001',name:'Agua',quantity:'2.5',unitPrice:undefined});
assert.equal(classifyImport(mapped,lookup).summary.importable,1);
assert.throws(()=>mapImportTable(['Código','Código'],[],mapping));
assert.throws(()=>mapImportTable(['Código','Unidades'],[],{sku:'Código',quantity:'Código'}));
assert.throws(()=>mapImportTable(['Código','Unidades'],[],{sku:'Otro',quantity:'Unidades'}));
assert.throws(()=>mapImportTable(['Código','Unidades'],[['A',{}]],{sku:'Código',quantity:'Unidades'}));
assert.throws(()=>mapImportTable(['Código','Unidades'],[['A',2,'sobrante']],{sku:'Código',quantity:'Unidades'}));
const missing=mapImportTable(['Código','Unidades'],[['AGUA-500']],{sku:'Código',quantity:'Unidades'});
assert.equal(classifyImport(missing,lookup).summary.rejected,1);

console.log(JSON.stringify({ filas: preview.summary, pruebasOk: true }, null, 2));
