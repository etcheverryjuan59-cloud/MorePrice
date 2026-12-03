# Modelos de importación y reportes — MORE PRICE

Estado: **Verificado local** (Node 24.22.3 y PostgreSQL 16.15) para modelos, plantillas, mapeo, migración v0.6 y ajuste de stock.
**Pendiente**: circuitos de escritura de productos, precios, proveedores, clientes y puntos de venta; rutas de descarga y reportes.

## Decisiones tomadas (titular, 02/12/2026)

1. **Migración v0.6 de clientes:** aprobada. Ver `database/more_price_migration_v0.6_clientes_proveedores_iva.sql`.
2. **Productos:** la importación puede **crear, modificar y quitar**. "Quitar" es **dar de baja** (estado INACTIVO), no borrar: el historial de ventas y movimientos no se puede eliminar.
3. **IVA:** el precio de venta **incluye IVA**. Cada producto tiene su tasa (22% por defecto; Uruguay: 22, 10 o 0), que se usa para separar neto e IVA al facturar. El cobro cobra el precio tal como está, sin cambios.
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

## Ajuste de stock (operación propia)

`POST /events/:id/inventory/adjustments` con `productId`, `delta` (con signo, hasta 3 decimales) y `reason` (obligatorio). Clave de idempotencia obligatoria.

- Solo administradores del evento.
- Misma clave y mismo cuerpo: devuelve la misma operación, sin movimiento nuevo. Misma clave con otro cuerpo: 409.
- Nunca deja el stock en negativo (se comprueba antes de escribir; la base lo impide desde v0.5).
- Cada ajuste queda como movimiento `STOCK_ADJUSTMENT` con antes, después, motivo y operación de origen.

Verificación: `backend/verify-stock-adjustment.mjs` contra PostgreSQL (permisos, signos, motivo, idempotencia, stock negativo, validaciones, carrera 5+5 sobre 9, reconstrucción del historial y conciliación sin filas).

## Reportes de exportación

| Reporte | Estado | Contenido |
|---|---|---|
| Movimientos (`backend/export-models.ts`) | Modelo definido | Fecha y hora, evento, ámbito (stock o caja), tipo de operación (incluye ventas y ajustes), producto o cuenta, variación, saldo antes y después, secuencia, usuario, motivo y operación de origen |

Filtros: evento (obligatorio), rango de fechas, ámbito, producto o cuenta.

Regla para que coincida con los paneles: **una sola consulta por indicador**, compartida entre el panel y la exportación.

## Punto de venta: IVA

El precio de venta ya incluye IVA, así que el cobro en efectivo cobra el precio tal como está. No hubo que cambiar la lógica de cobro. Para facturar, se separa el neto y el IVA con la tasa del producto: neto = precio / (1 + tasa).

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
- Rutas de descarga de plantillas y de exportación en la interfaz.
- Pruebas contra PostgreSQL con datos de ejemplo ficticios para cada circuito de escritura.
