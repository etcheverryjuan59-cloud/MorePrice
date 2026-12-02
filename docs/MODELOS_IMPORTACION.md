# Modelos de importación y reportes — MORE PRICE

Estado: **Verificado local** (Node 24.22.3) para modelos, plantillas y mapeo.
**Pendiente**: escritura de casi todos los sectores, rutas de descarga y reportes. Ver tablas.

## Principios

1. **Un modelo por sector.** Encabezados exactos, alias aceptados, tipos, largos y obligatoriedad. Fuente de verdad: `backend/import-models.ts`.
2. **Plantilla y validador comparten el modelo.** Lo prueba `verify-import-models.mjs`: cada plantilla se mapea contra sí misma sin errores ni advertencias.
3. **Nada se ignora en silencio.** Columna desconocida = advertencia visible en la vista previa. Columna que MORE PRICE todavía no guarda = error o advertencia explícita.
4. **Ambigüedad = decisión del operador.** Si dos columnas pueden ser el mismo campo, no se elige una: el operador indica cuál usar.
5. **Solo suma stock.** La reposición es un movimiento auditable; nunca fija cantidades absolutas.
6. **Plantilla disponible no es importación disponible.** Se distingue en el modelo (`templateAvailable` e `importable`).
7. **Los archivos de ejemplo recibidos** se usaron solo como referencia de formato. Sus datos de terceros (RUT, direcciones, teléfonos, correos) **no se guardaron** en el repositorio ni en la memoria.

## Sectores

| Sector | Plantilla | Obligatorias | Importación hoy | Falta |
|---|---|---|---|---|
| Stock (inventario inicial o reposición) | sí | Código, Cantidad, Motivo | **Sí** | Circuito de reposición ya existe (depende de PR #7) |
| Productos | sí | Código, Nombre | No | Escritura de productos y asignación al evento |
| Lista de precios del evento | sí | Código, Precio de venta, Moneda | No | Escritura de precios por evento |
| Proveedores | sí | Nombre | No | Tabla y escritura de proveedores |
| Clientes | sí | Nombre | No | Tabla de clientes (propuesta de migración, pendiente de tu aprobación) |
| Punto de venta (cajas y medios de cobro) | sí | Nombre, Tipo, Moneda | No | Alta de cuentas por evento |

Tipos de punto de venta: EFECTIVO, BANCO, QR, DÉBITO, CRÉDITO, OTRO (corresponden a los tipos de cuenta del esquema).

**Cuentas por cobrar:** se descartó como sector por decisión tuya. No hay modelo para ello.

Formato de las plantillas: CSV UTF-8 con BOM, separador `;`, una fila de ejemplo ficticia. Se generan con `node --experimental-transform-types backend/generate-import-templates.mjs` en `docs/plantillas/`. La versión `.xlsx` depende de la dependencia SheetJS que ya agregó Codex en su rama.

## Reportes de exportación

| Reporte | Estado | Contenido |
|---|---|---|
| Movimientos (`backend/export-models.ts`) | Modelo definido | Fecha y hora, evento, ámbito (stock o caja), tipo de operación, producto o cuenta, variación, saldo antes y después, secuencia, usuario, motivo y operación de origen |

El reporte de movimientos es la base de la trazabilidad pedida: desde los saldos actuales se puede reconstruir el historial, y cada línea apunta a la operación que la originó. Filtros: evento (obligatorio), rango de fechas, ámbito, producto o cuenta.

Regla para que coincida con los paneles: **una sola consulta por indicador**, compartida entre el panel y la exportación.

## Reglas de validación comunes

- Encabezados sin distinguir mayúsculas, espacios ni acentos.
- Largos: código 100, nombre 200, descripción 1000, notas 1000, email 255, dirección 300.
- Cantidades: mayores que cero, hasta 3 decimales. Precios: mayores o iguales a cero, hasta 4 decimales.
- Números: se aceptan `1.234,5`, `1234.5` y `1,5`. Un número ambiguo no se adivina: se observa.
- Códigos repetidos en el archivo: se observan, nunca se importan automáticamente.
- Estado: ACTIVO/INACTIVO (o ACTIVO/CERRADO en punto de venta). Si se omite es ACTIVO.

## Decisiones que necesito de vos

1. **Clientes:** ¿aprobás una migración nueva (v0.6) con la tabla de clientes? Propongo los campos del modelo (documento único, nombre, contacto, dirección, estado).
2. **Productos nuevos desde importación:** ¿se pueden crear? Hoy el circuito solo acepta productos existentes.
3. **Precio con o sin IVA:** MORE PRICE no guarda tasa de IVA. Sin esa definición los reportes de rentabilidad pueden leerse mal.
4. **Stock por depósito:** hoy es por evento. Un archivo con columna de depósito se rechaza, para no sumar stock de varias sucursales por error.
5. **Proveedores con dirección:** hoy no hay campo; se informa como advertencia.

## Tiempo real

Cada confirmación (venta, reposición, importación, cobro) actualiza los saldos en la misma transacción. Los paneles y reportes leen esos saldos. La actualización en pantalla sin recargar depende de Firebase, que todavía no está integrado.

## Pendiente

- Escritura de productos, precios, proveedores, clientes y puntos de venta con la misma disciplina de transacción, idempotencia y movimientos auditables.
- Rutas de descarga de plantillas y de exportación del reporte de movimientos en la interfaz.
- Pruebas contra PostgreSQL con datos de ejemplo ficticios.
