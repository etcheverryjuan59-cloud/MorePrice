# Modelos de importación y reportes — MORE PRICE

Estado: **Verificado local** (Node 24.22.3 y PostgreSQL 16.15) para modelos, plantillas, mapeo y migración v0.6.
**Pendiente**: circuitos de escritura de casi todos los sectores, rutas de descarga y reportes. Ver tablas.

## Decisiones tomadas (titular, 02/12/2026)

1. **Migración v0.6 de clientes:** aprobada. Ver `database/more_price_migration_v0.6_clientes_proveedores_iva.sql`.
2. **Productos:** la importación puede **crear, modificar y quitar**. "Quitar" es **dar de baja** (estado INACTIVO), no borrar: el historial de ventas y movimientos no se puede eliminar.
3. **IVA:** el precio de venta **no incluye IVA**. MORE PRICE aplica la tasa del producto al facturar: 22% por defecto (Uruguay: 22, 10 o 0).
4. **Stock por evento:** cada evento usa su propio stock, que se actualiza con cada interacción (ventas, reposiciones, ajustes). Todo movimiento de mercadería queda en el reporte de movimientos, igual que las ventas.
5. **Proveedores:** deben tener razón social, RUT, dirección, email y contacto. Son obligatorios en la importación.

## Sectores

| Sector | Plantilla | Obligatorias | Importación hoy | Falta |
|---|---|---|---|---|
| Stock (inventario inicial o reposición) | sí | Código, Cantidad, Motivo | **Sí** | Nada para la importación de stock |
| Productos (alta, modificación y baja) | sí | Código, Nombre | No | Circuito de escritura |
| Lista de precios del evento | sí | Código, Precio de venta, Moneda | No | Circuito de escritura |
| Proveedores | sí | Nombre, Razón social, RUT, Dirección, Email, Contacto | No | Circuito de escritura (tabla lista en v0.6) |
| Clientes | sí | Nombre | No | Circuito de escritura (tabla lista en v0.6) |
| Punto de venta (cajas y medios de cobro) | sí | Nombre, Tipo, Moneda | No | Ruta de alta de cuentas por evento |

Tipos de punto de venta: EFECTIVO, BANCO, QR, DÉBITO, CRÉDITO, OTRO.
Tipos de documento de cliente: RUT, CI, DNI, OTRO.

**Cuentas por cobrar:** descartadas por decisión del titular.

## Cambios de base de datos (migración v0.6, aditiva)

- **Clientes** (`more_price.customers`): catálogo global. Documento único por tipo cuando se informa.
- **Proveedores:** se agregan razón social, dirección y persona de contacto. El RUT es único cuando se informa.
- **Productos:** se agrega `tax_rate` (22 por defecto; solo 0, 10 o 22).

Los proveedores existentes quedan sin dirección, contacto ni razón social. La importación exige esos datos para altas nuevas; no se completan datos inventados.

Verificación: la cadena completa (v0.1 a v0.6) se aplica sin errores; 14 casos de prueba de las reglas nuevas pasan (inválidos fallan, válidos pasan); los verificadores existentes (venta en efectivo, autenticación, concurrencia y consultas por evento) siguen pasando sobre el esquema nuevo.

## Reportes de exportación

| Reporte | Estado | Contenido |
|---|---|---|
| Movimientos (`backend/export-models.ts`) | Modelo definido | Fecha y hora, evento, ámbito (stock o caja), tipo de operación (incluye ventas), producto o cuenta, variación, saldo antes y después, secuencia, usuario, motivo y operación de origen |

Filtros: evento (obligatorio), rango de fechas, ámbito, producto o cuenta.

Hoy no existe la operación de **ajuste de stock**. Cuando se agregue, debe registrarse con motivo y aparecerá en este reporte.

Regla para que coincida con los paneles: **una sola consulta por indicador**, compartida entre el panel y la exportación.

## Punto de venta: IVA (decisión pendiente, importante)

El cobro en efectivo actual cobra **el precio sin IVA**. Con la decisión 3, el cliente debería pagar precio + IVA en la venta. Hoy el sistema cobra menos del 22% que corresponde. Esto cambia el importe de cada venta, incluida la prueba de aceptación (dos bebidas de UYU 100 pasarían de UYU 200 a UYU 244), así que **no lo cambié sin tu confirmación**.

Propuesta: en el punto de venta, mostrar neto, IVA por tasa del producto y total; el cobro y la venta registran el total; el reporte de movimientos muestra neto e IVA por línea.

## Validación común

- Encabezados sin distinguir mayúsculas, espacios ni acentos.
- Largos: código 100, nombre 200, razón social 200, descripción 1000, notas 1000, email 255, dirección 300, contacto 150.
- Cantidades: mayores que cero, hasta 3 decimales. Precios: mayores o iguales a cero, hasta 4 decimales.
- Números: se aceptan `1.234,5`, `1234.5` y `1,5`. Un número ambiguo no se adivina: se observa.
- Si dos columnas del archivo pueden ser el mismo campo, se pide al operador que elija. Nunca se elige en silencio.
- Una columna desconocida se informa como advertencia. Una columna de depósito se rechaza (el stock es por evento).
- Códigos repetidos en el archivo: se observan, no se importan automáticamente.

## Pendiente

- Circuitos de escritura de productos, precios, proveedores, clientes y puntos de venta, con transacción, idempotencia y movimientos auditables. Codex puede tomar la escritura sobre este modelo.
- Decisión sobre IVA en el punto de venta (arriba).
- Ajuste de stock como operación propia.
- Rutas de descarga de plantillas y de exportación en la interfaz.
- Pruebas contra PostgreSQL con datos de ejemplo ficticios para cada circuito de escritura.
