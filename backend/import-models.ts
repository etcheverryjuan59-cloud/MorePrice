// Modelos oficiales de importación de MORE PRICE, uno por sector.
// Fuente de verdad para: encabezados de las plantillas descargables, alias aceptados al mapear
// columnas, tipos esperados y reglas de longitud. Los archivos de ejemplo recibidos (otros sistemas)
// solo se usaron como referencia de formato; ningún dato de ellos forma parte de este modelo.
//
// Regla general: una columna que el archivo trae y el modelo no reconoce NUNCA se ignora en silencio.
// Se informa como advertencia en la vista previa, y el operador decide antes de confirmar.

export type ColumnType = 'text' | 'sku' | 'quantity' | 'money' | 'currency' | 'status' | 'email' | 'document' | 'paymentType' | 'taxRate' | 'action' | 'documentType';

export type ModelColumn = {
  key: string;
  header: string;          // encabezado exacto de la plantilla
  aliases: string[];       // otros nombres aceptados al mapear (sin distinguir mayúsculas ni acentos)
  required: boolean;
  type: ColumnType;
  maxLength?: number;
  example: string;         // valor ficticio de ejemplo; nunca datos reales
  note: string;            // qué significa y qué pasa si se omite
};

export type ImportModel = {
  id: 'productos' | 'stock' | 'lista_precios' | 'proveedores' | 'clientes' | 'puntos_de_venta';
  title: string;
  sector: string;
  templateAvailable: boolean; // se puede descargar la plantilla (el modelo está definido)
  importable: boolean;        // existe el circuito de escritura: hoy solo stock
  pendingReason?: string;     // por qué todavía no se puede importar
  uniqueKey: string;       // columna que identifica cada fila
  columns: ModelColumn[];
  blockingColumns: { header: string; aliases: string[]; reason: string }[]; // presentes => error, no advertencia
};

const col = (c: ModelColumn) => c;

export const IMPORT_MODELS: ImportModel[] = [
  {
    id: 'productos',
    title: 'Catálogo de productos',
    sector: 'Productos',
    templateAvailable: true,
    importable: false,
    pendingReason: 'Falta la escritura de productos (alta, modificación y baja).',
    uniqueKey: 'sku',
    columns: [
      col({ key: 'sku', header: 'Código', aliases: ['Codigo', 'SKU', 'Código producto'], required: true, type: 'sku', maxLength: 100, example: 'PROD-001', note: 'Único en todo el sistema. Se guarda en mayúsculas.' }),
      col({ key: 'accion', header: 'Acción', aliases: ['Accion'], required: false, type: 'action', example: 'CREAR', note: 'CREAR, MODIFICAR o QUITAR. Si se omite: CREAR si el código no existe, MODIFICAR si existe. QUITAR da de baja el producto (no lo borra: el historial se conserva).' }),
      col({ key: 'nombre', header: 'Nombre', aliases: ['Descripción', 'Descripcion', 'Producto'], required: true, type: 'text', maxLength: 200, example: 'Agua mineral 500 ml', note: 'Nombre visible en el punto de venta.' }),
      col({ key: 'descripcion', header: 'Descripción ampliada', aliases: ['Descripcion ampliada'], required: false, type: 'text', maxLength: 1000, example: 'Botella de plástico', note: 'Opcional.' }),
      col({ key: 'unidad', header: 'Unidad', aliases: ['Unidad de medida'], required: false, type: 'text', maxLength: 30, example: 'UNIDAD', note: 'Si se omite se usa UNIDAD.' }),
      col({ key: 'tasa_iva', header: 'Tasa IVA', aliases: ['IVA', 'Tasa de IVA'], required: false, type: 'taxRate', example: '22', note: 'Uruguay: 22, 10 o 0. Si se omite es 22. Se usa para separar neto e IVA del precio al facturar.' }),
      col({ key: 'estado', header: 'Estado', aliases: [], required: false, type: 'status', example: 'ACTIVO', note: 'ACTIVO o INACTIVO. Si se omite es ACTIVO.' }),
    ],
    blockingColumns: [],
  },
  {
    id: 'stock',
    title: 'Ingreso de stock (inventario inicial o reposición)',
    sector: 'Inventario',
    templateAvailable: true,
    importable: true,
    uniqueKey: 'sku',
    columns: [
      col({ key: 'sku', header: 'Código', aliases: ['Codigo', 'SKU'], required: true, type: 'sku', maxLength: 100, example: 'PROD-001', note: 'Debe existir en el catálogo y estar asignado al evento.' }),
      col({ key: 'cantidad', header: 'Cantidad', aliases: ['Stock', 'Cantidad inicial'], required: true, type: 'quantity', example: '10', note: 'Mayor que cero, hasta 3 decimales. Se SUMA al stock actual; nunca lo reemplaza.' }),
      col({ key: 'motivo', header: 'Motivo', aliases: ['Observación', 'Observacion'], required: true, type: 'text', maxLength: 200, example: 'Inventario inicial', note: 'Queda registrado en el historial de movimientos.' }),
    ],
    blockingColumns: [
      { header: 'Depósito', aliases: ['Deposito', 'Sucursal', 'Sucursal Id'], reason: 'Todavía no hay depósitos separados: el stock es por evento. Quitá la columna o consultá antes de importar.' },
    ],
  },
  {
    id: 'lista_precios',
    title: 'Lista de precios del evento',
    sector: 'Precios',
    templateAvailable: true,
    importable: false,
    pendingReason: 'Falta la escritura de precios por evento.',
    uniqueKey: 'sku',
    columns: [
      col({ key: 'sku', header: 'Código', aliases: ['Codigo', 'SKU'], required: true, type: 'sku', maxLength: 100, example: 'PROD-001', note: 'Producto del catálogo.' }),
      col({ key: 'precio', header: 'Precio de venta', aliases: ['Precio'], required: true, type: 'money', example: '100', note: 'Precio final con IVA incluido. Mayor o igual a cero, hasta 4 decimales. Sin separadores de miles.' }),
      col({ key: 'moneda', header: 'Moneda', aliases: [], required: true, type: 'currency', example: 'UYU', note: 'UYU o USD.' }),
    ],
    blockingColumns: [],
  },
  {
    id: 'proveedores',
    title: 'Proveedores',
    sector: 'Proveedores',
    templateAvailable: true,
    importable: false,
    pendingReason: 'Falta la escritura de proveedores (migración v0.6 aprobada; falta el circuito de importación).',
    uniqueKey: 'documento',
    columns: [
      col({ key: 'nombre', header: 'Nombre', aliases: ['Nombre comercial'], required: true, type: 'text', maxLength: 200, example: 'Proveedor Ejemplo', note: 'Nombre con el que se identifica al proveedor.' }),
      col({ key: 'razon_social', header: 'Razón social', aliases: ['Razon social', 'Razón Social', 'Razon Social'], required: true, type: 'text', maxLength: 200, example: 'Proveedor Ejemplo SA', note: 'Obligatoria.' }),
      col({ key: 'documento', header: 'RUT', aliases: ['RUC', 'R.U.T', 'Documento'], required: true, type: 'document', maxLength: 50, example: '210000000012', note: 'Obligatorio. Único: no puede repetirse entre proveedores.' }),
      col({ key: 'direccion', header: 'Dirección', aliases: ['Direccion'], required: true, type: 'text', maxLength: 300, example: 'Calle Ejemplo 123', note: 'Obligatoria.' }),
      col({ key: 'email', header: 'Email', aliases: ['Correo', 'Correo electrónico'], required: true, type: 'email', maxLength: 255, example: 'contacto@ejemplo.com', note: 'Obligatorio, con formato de correo válido.' }),
      col({ key: 'contacto', header: 'Contacto', aliases: ['Persona de contacto', 'Nombre de contacto'], required: true, type: 'text', maxLength: 150, example: 'Ana Ejemplo', note: 'Persona de contacto. Obligatoria.' }),
      col({ key: 'telefono', header: 'Teléfono', aliases: ['Telefono'], required: false, type: 'text', maxLength: 50, example: '29000000', note: 'Opcional.' }),
      col({ key: 'notas', header: 'Notas', aliases: ['Observaciones'], required: false, type: 'text', maxLength: 1000, example: 'Entrega los martes', note: 'Opcional.' }),
      col({ key: 'estado', header: 'Estado', aliases: [], required: false, type: 'status', example: 'ACTIVO', note: 'ACTIVO o INACTIVO. Si se omite es ACTIVO.' }),
    ],
    blockingColumns: [],
  },
  {
    id: 'clientes',
    title: 'Clientes',
    sector: 'Clientes',
    templateAvailable: true,
    importable: false,
    pendingReason: 'Tabla de clientes aprobada (migración v0.6). Falta el circuito de importación.',
    uniqueKey: 'documento',
    columns: [
      col({ key: 'nombre', header: 'Nombre', aliases: ['Razón social', 'Razon Social', 'Nombre y apellido'], required: true, type: 'text', maxLength: 200, example: 'Cliente Ejemplo', note: 'Nombre o razón social.' }),
      col({ key: 'tipo_documento', header: 'Tipo de documento', aliases: ['Tipo documento'], required: false, type: 'documentType', example: 'CI', note: 'RUT, CI, DNI u OTRO. Si se omite es OTRO.' }),
      col({ key: 'documento', header: 'Documento', aliases: ['RUT', 'R.U.T', 'CI', 'C.I', 'DNI', 'D.N.I'], required: false, type: 'document', maxLength: 50, example: '12345678', note: 'Si se informa, no puede repetirse para el mismo tipo de documento.' }),
      col({ key: 'telefono', header: 'Teléfono', aliases: ['Telefono'], required: false, type: 'text', maxLength: 50, example: '099000000', note: 'Opcional.' }),
      col({ key: 'email', header: 'Email', aliases: ['Correo', 'Correo electrónico'], required: false, type: 'email', maxLength: 255, example: 'cliente@ejemplo.com', note: 'Opcional, con formato de correo válido.' }),
      col({ key: 'direccion', header: 'Dirección', aliases: ['Direccion'], required: false, type: 'text', maxLength: 300, example: 'Calle Ejemplo 123', note: 'Opcional.' }),
      col({ key: 'notas', header: 'Notas', aliases: ['Observaciones'], required: false, type: 'text', maxLength: 1000, example: 'Compra en efectivo', note: 'Opcional.' }),
      col({ key: 'estado', header: 'Estado', aliases: [], required: false, type: 'status', example: 'ACTIVO', note: 'ACTIVO o INACTIVO. Si se omite es ACTIVO.' }),
    ],
    blockingColumns: [],
  },
  {
    id: 'puntos_de_venta',
    title: 'Puntos de venta (cajas y medios de cobro del evento)',
    sector: 'Punto de venta',
    templateAvailable: true,
    importable: false,
    pendingReason: 'Falta la ruta de alta de cuentas (cajas) por evento.',
    uniqueKey: 'nombre',
    columns: [
      col({ key: 'nombre', header: 'Nombre', aliases: ['Caja', 'Punto de venta'], required: true, type: 'text', maxLength: 150, example: 'Caja principal', note: 'Único dentro del evento.' }),
      col({ key: 'tipo', header: 'Tipo', aliases: ['Medio de cobro'], required: true, type: 'paymentType', example: 'EFECTIVO', note: 'EFECTIVO, BANCO, QR, DÉBITO, CRÉDITO u OTRO.' }),
      col({ key: 'moneda', header: 'Moneda', aliases: [], required: true, type: 'currency', example: 'UYU', note: 'UYU o USD.' }),
      col({ key: 'estado', header: 'Estado', aliases: [], required: false, type: 'status', example: 'ACTIVO', note: 'ACTIVO o CERRADO. Si se omite es ACTIVO.' }),
    ],
    blockingColumns: [],
  },
];

export function getModel(id: string): ImportModel | undefined {
  return IMPORT_MODELS.find(m => m.id === id);
}

// Encabezados sin acentos ni mayúsculas, para comparar archivos con el modelo.
export function normalizeHeader(raw: string): string {
  return raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Mapea encabezados de un archivo a columnas del modelo. Devuelve errores bloqueantes y advertencias.
export function mapHeaders(model: ImportModel, headers: string[]) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const mapping: Record<string, number> = {};
  const seen = new Map<string, number>();
  headers.forEach((h, i) => {
    const n = normalizeHeader(h);
    if (!n) return;
    if (seen.has(n)) errors.push(`El encabezado "${h}" está repetido`);
    seen.set(n, i);
  });
  for (const c of model.columns) {
    const names = [c.header, ...c.aliases].map(normalizeHeader);
    // Todas las columnas del archivo que podrían corresponder a este campo
    const hits = [...new Set(names.map(n => seen.get(n)).filter((i): i is number => i !== undefined))];
    if (hits.length > 1) {
      // Nunca elegir en silencio: el operador debe indicar cuál usar en el mapeo
      errors.push(`Hay ${hits.length} columnas que podrían ser "${c.header}" (${hits.map(i => `"${headers[i]}"`).join(', ')}). Elegí cuál usar antes de importar`);
    } else if (hits.length === 1) mapping[c.key] = hits[0];
    else if (c.required) errors.push(`Falta la columna obligatoria "${c.header}"`);
  }
  for (const b of model.blockingColumns) {
    const names = [b.header, ...b.aliases].map(normalizeHeader);
    if (names.some(n => seen.has(n))) errors.push(b.reason);
  }
  const known = new Set(model.columns.flatMap(c => [c.header, ...c.aliases].map(normalizeHeader)));
  for (const b of model.blockingColumns) for (const a of [b.header, ...b.aliases]) known.add(normalizeHeader(a));
  for (const [n, i] of seen) {
    if (!known.has(n)) warnings.push(`La columna "${headers[i]}" no se reconoce y no se importará`);
  }
  return { mapping, errors, warnings };
}

// Plantilla CSV: encabezados exactos, una fila de ejemplo ficticia, separador ';' (Excel en español) y BOM UTF-8.
export function templateCsv(model: ImportModel): string {
  if (!model.templateAvailable) throw new Error(`La plantilla "${model.title}" todavía no está disponible`);
  const q = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = model.columns.map(c => q(c.header)).join(';');
  const example = model.columns.map(c => q(c.example)).join(';');
  return '\uFEFF' + header + '\r\n' + example + '\r\n';
}
