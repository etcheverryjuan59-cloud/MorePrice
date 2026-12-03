import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const here = import.meta.dirname;
const M = await import(pathToFileURL(join(here, 'import-models.ts')));
const { IMPORT_MODELS, getModel, mapHeaders, templateCsv, normalizeHeader } = M;
const E = await import(pathToFileURL(join(here, 'export-models.ts')));

// 1) Cada modelo soportado es coherente consigo mismo
for (const model of IMPORT_MODELS) {
  const headers = model.columns.map(c => normalizeHeader(c.header));
  assert.equal(new Set(headers).size, headers.length, `${model.id}: encabezados repetidos`);
  // Un nombre no puede apuntar a dos columnas distintas (repetirlo dentro de la misma columna es inocuo)
  const owner = new Map();
  for (const c of model.columns) for (const n of [c.header, ...c.aliases].map(normalizeHeader)) {
    assert.ok(!owner.has(n) || owner.get(n) === c.key, `${model.id}: "${n}" apunta a dos columnas`);
    owner.set(n, c.key);
  }
  assert.ok(model.columns.some(c => c.key === model.uniqueKey), `${model.id}: la clave única debe ser una columna`);
  for (const c of model.columns) {
    assert.ok(c.example.length > 0, `${model.id}.${c.key}: falta ejemplo`);
    if (c.maxLength) assert.ok(c.example.length <= c.maxLength, `${model.id}.${c.key}: el ejemplo excede el largo máximo`);
    assert.ok(c.note.length > 0, `${model.id}.${c.key}: falta explicación`);
  }
  // El ejemplo de la plantilla debe pasar el mapeo de su propio modelo sin errores
  const res = mapHeaders(model, model.columns.map(c => c.header));
  assert.deepEqual(res.errors, [], `${model.id}: la plantilla no se mapea contra sí misma`);
  assert.deepEqual(res.warnings, [], `${model.id}: la plantilla genera advertencias`);
  // Importación disponible <=> no hay motivo pendiente. Sin circuito de escritura, no se puede prometer importar.
  assert.equal(model.importable, !model.pendingReason, `${model.id}: importable y pendingReason deben coincidir`);
  assert.ok(model.templateAvailable, `${model.id}: todo modelo definido tiene plantilla`);
}
assert.deepEqual(IMPORT_MODELS.filter(m => m.importable).map(m => m.id), ['stock'], 'hoy solo stock tiene circuito de escritura');
for (const id of ['productos','lista_precios','proveedores','clientes','puntos_de_venta']) {
  assert.ok(getModel(id), `falta el modelo ${id}`);
}
assert.ok(!getModel('clientes').importable, 'clientes no es importable hasta tener tabla');

// 2) Ningún modelo sin plantilla queda: clientes y puntos de venta se pueden preparar aunque no se importen
for (const id of ['clientes','puntos_de_venta']) assert.doesNotThrow(() => templateCsv(getModel(id)));
const sinPlantilla = { ...getModel('clientes'), templateAvailable: false };
assert.throws(() => templateCsv(sinPlantilla), /todavía no está disponible/);

// 2b) Reporte de movimientos: columnas únicas y ámbito explícito
const rep = E.getReport('movimientos');
const hdr = rep.columns.map(c => c.header);
assert.equal(new Set(hdr).size, hdr.length, 'reporte: encabezados repetidos');
assert.ok(rep.columns.some(c => c.key === 'antes') && rep.columns.some(c => c.key === 'despues'), 'el reporte debe mostrar antes y después');
assert.ok(rep.columns.some(c => c.key === 'secuencia') && rep.columns.some(c => c.key === 'operacion'), 'el reporte debe permitir reconstruir el historial');
assert.equal(E.reportHeaderCsv(rep).replace('\uFEFF','').trim(), hdr.join(';'));

// 3) Plantilla CSV: BOM, encabezados exactos, una fila de ejemplo y separador ';'
const prod = getModel('productos');
const csv = templateCsv(prod);
assert.equal(csv.charCodeAt(0), 0xFEFF, 'debe llevar BOM UTF-8 para que Excel lea los acentos');
const [h, ex] = csv.replace('\uFEFF', '').trim().split(/\r\n/);
assert.equal(h, prod.columns.map(c => c.header).join(';'));
assert.equal(ex, prod.columns.map(c => c.example).join(';'));
assert.equal(csv.trim().split(/\r\n/).length, 2, 'una sola fila de ejemplo');

// Un valor con ';' o comillas se escapa para no romper columnas
const tricky = { ...prod, columns: [{ ...prod.columns[0], header: 'A;B', example: 'x"y;z' }] };
assert.equal(templateCsv(tricky).replace('\uFEFF', '').split('\r\n')[0], '"A;B"');
assert.equal(templateCsv(tricky).replace('\uFEFF', '').split('\r\n')[1], '"x""y;z"');

// 4) Archivos de ejemplo reales (encabezados) se mapean SIN errores silenciosos
const siigoProductos = ['Código', 'Código 2', 'Descripción', 'Descripción ampliada', 'Tipo', 'Moneda', 'Tasa IVA', 'Precio', 'Precio incluye IVA', 'Categoría', 'Usa Stock', 'Tiene Variantes', 'Nombre', 'Utilidad', 'Etiquetas', 'Acción'];
const pr = mapHeaders(prod, siigoProductos);
assert.equal(pr.mapping.sku, 0);
assert.ok(pr.errors.some(e => e.includes('"Nombre"') && e.includes('"Descripción"')), 'productos: "Descripción" y "Nombre" compiten por el nombre: el operador debe elegir');
assert.ok(!('nombre' in pr.mapping), 'con ambigüedad no se asigna nada en silencio');
assert.ok(pr.warnings.some(w => w.includes('"Tipo"')), 'columnas no reconocidas se informan');
assert.equal(pr.mapping.tasa_iva, 6, '"Tasa IVA" se asigna a la tasa de IVA del producto');
assert.ok(!pr.warnings.some(w => w.includes('"Tasa IVA"')), 'la tasa de IVA no genera advertencia');
assert.ok(pr.warnings.some(w => w.includes('"Precio"')), 'el precio no pertenece a productos: se informa, no se importa en silencio');
assert.ok(pr.warnings.some(w => w.includes('"Código 2"')), 'códigos alternativos se informan');

const stock = getModel('stock');
const siigoStock = ['Código', 'Código 2', 'Nombre', 'Sucursal Id', 'Nombre', 'Stock'];
const sr = mapHeaders(stock, siigoStock);
assert.ok(sr.errors.some(e => e.includes('Depósito') || e.includes('Todavía no hay depósitos')), 'la sucursal bloquea: no se suma stock por depósito sin decisión');
assert.ok(sr.errors.some(e => e.includes('"Motivo"')), 'el motivo es obligatorio');

const lp = getModel('lista_precios');
const siigoPrecios = ['Id. Interno', 'Código', 'Producto', 'Tipo cliente contribuyente', 'Tasa IVA', 'Precio sin IVA'];
const lr = mapHeaders(lp, siigoPrecios);
assert.ok(lr.errors.some(e => e.includes('"Moneda"')), 'falta moneda');
assert.ok(lr.warnings.some(w => w.includes('"Precio sin IVA"')), '"Precio sin IVA" no se confunde con "Precio de venta": se informa');

const prov = getModel('proveedores');
const siigoProv = ['R.U.T', 'Razon Social', 'Dirección', 'Teléfono', 'Email'];
const provR = mapHeaders(prov, siigoProv);
// Proveedores: nombre, razón social, RUT, dirección, email y contacto son obligatorios
const provR2 = mapHeaders(prov, ['R.U.T', 'Razon Social', 'Dirección', 'Teléfono', 'Email']);
assert.equal(provR2.mapping.documento, 0, 'R.U.T se asigna al documento');
assert.equal(provR2.mapping.razon_social, 1, 'Razon Social se asigna a razón social (no al nombre comercial)');
assert.equal(provR2.mapping.direccion, 2, 'la dirección se reconoce');
assert.equal(provR2.mapping.email, 4, 'el email se reconoce');
assert.ok(provR2.errors.some(e => e.includes('"Nombre"')), 'falta el nombre comercial: error');
assert.ok(provR2.errors.some(e => e.includes('"Contacto"')), 'falta el contacto: error, no se importa sin él');
assert.ok(!provR2.warnings.some(w => w.includes('"Dirección"')), 'la dirección ya no se informa como desconocida');
const provCompleto = mapHeaders(prov, ['Nombre', 'Razón social', 'RUT', 'Dirección', 'Email', 'Contacto']);
assert.deepEqual(provCompleto.errors, [], 'proveedor con los datos obligatorios mapea sin errores');

// 5) Errores de estructura
assert.ok(mapHeaders(prod, ['Código', 'codigo', 'Nombre']).errors.some(e => e.includes('repetido')), 'encabezados repetidos');
assert.ok(mapHeaders(prod, ['Nombre']).errors.some(e => e.includes('"Código"')), 'falta la clave');
assert.ok(mapHeaders(prod, ['Código']).errors.some(e => e.includes('"Nombre"')), 'falta el nombre');
assert.deepEqual(mapHeaders(prod, ['  Código ', 'NOMBRE']).errors, [], 'espacios, mayúsculas y acentos no importan');

console.log(JSON.stringify({ plantillas: IMPORT_MODELS.map(m => m.id), importables: IMPORT_MODELS.filter(m => m.importable).map(m => m.id), reportes: E.EXPORT_REPORTS.map(r => r.id), pruebasOk: true }, null, 2));
