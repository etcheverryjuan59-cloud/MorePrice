import { createHash } from 'node:crypto';

// Núcleo de importación de inventario. Lógica pura: no lee archivos ni escribe en la base.
// La vista previa y la confirmación usan esta misma función, y el servidor la vuelve a ejecutar
// al confirmar: nunca se confía en la clasificación enviada por el cliente.
// Regla de integridad: la importación solo SUMA stock mediante movimientos auditables de reposición.
// Nunca fija cantidades absolutas ni cambia precios existentes.

export type ImportMapping = {
  sku: string;        // nombre de la columna del archivo con el código de producto
  quantity: string;   // columna con la cantidad a ingresar
  name?: string;      // columna con la descripción (opcional si el producto ya existe)
  unitPrice?: string; // columna con el precio (solo informativo: no modifica precios existentes)
};

export type CatalogEntry = { productId: string; name: string; status: string; inEvent: boolean; eventStatus?: string };
export type CatalogLookup = (sku: string) => CatalogEntry | undefined;

export type ImportRow = { row: number; sku: string; name: string; quantity: string; unitPrice?: string };

// Adapters provide displayed cell text, including leading zeros in product codes.
// Duplicate headers are rejected before converting the table to named fields.
export function mapImportTable(headers: string[], cells: unknown[][], mapping: ImportMapping): ImportRow[] {
  if (!headers.length || headers.some(h => typeof h !== 'string' || !h.trim()) ||
      new Set(headers).size !== headers.length) {
    throw new Error('Las columnas deben tener nombres únicos y completos');
  }
  if (!mapping.sku || !mapping.quantity) throw new Error('Asigná código y cantidad');
  const selected = [mapping.sku, mapping.quantity, mapping.name, mapping.unitPrice]
    .filter((field): field is string => field !== undefined);
  if (new Set(selected).size !== selected.length || selected.some(field => !headers.includes(field))) {
    throw new Error('El mapeo contiene columnas repetidas o inexistentes');
  }
  const column = (name: string | undefined) => name === undefined ? -1 : headers.indexOf(name);
  const indexes = {sku: column(mapping.sku), quantity: column(mapping.quantity),
    name: column(mapping.name), unitPrice: column(mapping.unitPrice)};
  const text = (row: unknown[], index: number): string => {
    const value = row[index];
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    throw new Error('Hay celdas con tipos no admitidos');
  };
  return cells.map((row, index) => {
    if (!Array.isArray(row) || row.length > headers.length) {
      throw new Error('La fila no coincide con las columnas');
    }
    return {row: index + 2, sku: text(row, indexes.sku), quantity: text(row, indexes.quantity),
      name: text(row, indexes.name),
      unitPrice: mapping.unitPrice === undefined ? undefined : text(row, indexes.unitPrice)};
  });
}
export type Classified = { row: number; sku: string; quantity?: string; productId?: string; codes: string[] };
export type ImportPreview = {
  summary: { total: number; importable: number; observed: number; rejected: number; quantityTotal: string };
  importable: Classified[];
  observed: Classified[];
  rejected: Classified[];
  batchFingerprint: string;
};

const QTY = /^\d{1,12}(\.\d{1,3})?$/;

// Acepta "1.234,5", "1234.5", "1,5" y "1234". Devuelve null si el valor no es un decimal válido.
export function normalizeQuantity(raw: unknown): string | null {
  return normalizeDecimal(raw, 3);
}

function normalizeDecimal(raw: unknown, precision: number): string | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    raw = String(raw);
  }
  if (typeof raw !== 'string') return null;
  let v = raw.trim();
  if (!v) return null;
  if (v.includes(',') && v.includes('.')) {
    const grouped = v.lastIndexOf(',') > v.lastIndexOf('.')
      ? /^\d{1,3}(\.\d{3})+,\d+$/
      : /^\d{1,3}(,\d{3})+\.\d+$/;
    if (!grouped.test(v)) return null;
    v = v.lastIndexOf(',') > v.lastIndexOf('.') ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '');
  } else if (v.includes(',')) {
    v = v.replace(',', '.');
  }
  if (!(precision === 3 ? QTY : /^\d{1,12}(\.\d{1,4})?$/).test(v)) return null;
  const [int, frac = ''] = v.split('.');
  const normalized = (int.replace(/^0+(?=\d)/, '') || '0') + (frac ? '.' + frac.padEnd(precision, '0') : '');
  return normalized;
}

export function positive(q: string): boolean {
  return /[1-9]/.test(q.replace('.', ''));
}

function normalizeSku(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().replace(/\s+/g, ' ').toUpperCase();
}

export function classifyImport(rows: ImportRow[], lookup: CatalogLookup): ImportPreview {
  const skuCounts = new Map<string, number>();
  for (const r of rows) {
    const sku = normalizeSku(r.sku);
    if (sku) skuCounts.set(sku, (skuCounts.get(sku) ?? 0) + 1);
  }

  const importable: Classified[] = [];
  const observed: Classified[] = [];
  const rejected: Classified[] = [];

  for (const r of rows) {
    const sku = normalizeSku(r.sku);
    const base = { row: r.row, sku };
    const rejectCodes: string[] = [];
    const observeCodes: string[] = [];

    if (!sku) rejectCodes.push('SKU_VACIO');
    const quantity = normalizeQuantity(r.quantity);
    const signed = typeof r.quantity === 'string' && /^\s*-/.test(r.quantity);
    if (signed) rejectCodes.push('CANTIDAD_NO_POSITIVA');
    else if (quantity === null) rejectCodes.push('CANTIDAD_INVALIDA');
    else if (!positive(quantity)) rejectCodes.push('CANTIDAD_NO_POSITIVA');
    if (r.unitPrice !== undefined && r.unitPrice !== '' && normalizeDecimal(r.unitPrice, 4) === null) {
      observeCodes.push('PRECIO_INVALIDO');
    }
    if (sku && (skuCounts.get(sku) ?? 0) > 1) observeCodes.push('SKU_DUPLICADO_EN_ARCHIVO');

    const entry = sku ? lookup(sku) : undefined;
    if (sku && !entry) {
      if (!r.name?.trim()) rejectCodes.push('PRODUCTO_NUEVO_SIN_DESCRIPCION');
      else observeCodes.push('PRODUCTO_NO_EXISTE_EN_CATALOGO');
    }
    if (entry) {
      if (entry.status !== 'ACTIVE') rejectCodes.push('PRODUCTO_INACTIVO');
      else if (!entry.inEvent) observeCodes.push('PRODUCTO_NO_ASIGNADO_AL_EVENTO');
      else if (entry.eventStatus !== 'ACTIVE') rejectCodes.push('PRODUCTO_INACTIVO_EN_EVENTO');
      if (r.name?.trim() && r.name.trim().toLowerCase() !== entry.name.trim().toLowerCase()) {
        observeCodes.push('DESCRIPCION_DIFERENTE_DEL_CATALOGO');
      }
    }

    if (rejectCodes.length) rejected.push({ ...base, quantity: quantity ?? undefined, codes: [...rejectCodes, ...observeCodes] });
    else if (observeCodes.length || !entry) observed.push({ ...base, quantity: quantity!, productId: entry?.productId, codes: observeCodes });
    else importable.push({ ...base, quantity: quantity!, productId: entry.productId, codes: [] });
  }

  const quantityTotal = formatUnits(importable.reduce((acc, r) => acc + units3(r.quantity!), 0n));

  const fingerprintBasis = importable.map(r => [r.sku, r.productId, formatUnits(units3(r.quantity!))]);
  const batchFingerprint = createHash('sha256').update(JSON.stringify(['import-inventory-v1', fingerprintBasis])).digest('hex');

  return {
    summary: { total: rows.length, importable: importable.length, observed: observed.length, rejected: rejected.length, quantityTotal },
    importable, observed, rejected, batchFingerprint,
  };
}

function units3(q: string): bigint {
  const [int, frac = ''] = q.split('.');
  return BigInt(int) * 1000n + BigInt(frac.padEnd(3, '0'));
}

function formatUnits(u: bigint): string {
  const int = u / 1000n;
  const frac = (u % 1000n).toString().padStart(3, '0');
  return int.toString() + '.' + frac;
}
