# Handoff de Claude para Codex — 2026-12-03

Este documento traspasa el trabajo de Claude a Codex. Codex debe leerlo antes de intervenir y, al integrar, enlazarlo desde `docs/HANDOFF.md`.

Estado de las etiquetas: **Verificado local** = ejecutado en PostgreSQL 16.15 con Node 24.22.3. **Revisado estáticamente** = leído y razonado. **Sin probar** = escrito sin ejecutar. Ninguna pieza está verificada en PostgreSQL 18, la versión de la máquina del titular.

## 1. Cadena de PR y orden de integración

| Orden | PR | Rama | Contenido | Base | Estado |
|---|---|---|---|---|---|
| 1 | #7 | `codex/importacion-archivos` | Lectura de XLS, XLSX y PDF, vista previa (trabajo de Codex) | `main` | Abierto |
| 2 | #9 | `claude/modelos-importacion` | Modelos de importación por sector y reporte de movimientos | #7 | Abierto |
| 3 | #10 | `claude/clientes-iva` | Migración v0.6: clientes, proveedores, IVA por producto | #9 | Abierto |
| 4 | #11 | `claude/ajuste-stock` | Ajuste de stock como operación propia | #10 | Abierto |
| 5 | #12 | `claude/escritura-clientes-proveedores` | Escritura de clientes y proveedores con auditoría e idempotencia | #11 | Abierto |
| 6 | #13 | `claude/productos-precios` | Escritura de productos y precios por evento | #12 | Abierto |
| — | #15 | `claude/task-board` | Tablero de tareas de la directiva | `main` | Abierto, sin código |
| — | #16 | `claude/revision-directiva` | Revisión de la directiva y hallazgo de fechas | `main` | Abierto, sin código |
| — | #18 | `claude/especificacion-visual` | Especificación visual del inicio de sesión y selector de eventos | `main` | Abierto, sin código |

Si #7 cambia, rebasar #9 a #13 sobre la nueva base. Integrar en el orden indicado: cada PR apila sobre el anterior.

## 2. Verificaciones realizadas y comandos

Entorno de prueba (reproducible): PostgreSQL 16.15 en un clúster aislado en el puerto 55439; Node 24.22.3 (`npm` de `node@24`). El clúster de Claude no es el de Juan: usar la base de prueba propia.

Variables: `MORE_PRICE_PGPORT` (puerto aislado, nunca 5432), `MORE_PRICE_PGUSER`, `MORE_PRICE_TEST_PASSWORD`, `MORE_PRICE_BACKEND` (ruta a `backend/`). La base usada por los verificadores es `more_price_test`.

Cadena de migraciones, aplicada en orden sobre base limpia: `database/more_price_schema_v0.1.sql`, `more_price_migration_v0.2_request_fingerprint.sql`, `v0.3_auth.sql`, `v0.4_platform_admins.sql`, `v0.5_nonnegative_inventory.sql`, `v0.6_clientes_proveedores_iva.sql`. Resultado: sin errores.

Pruebas y resultado (PG16.15, Node 24.22.3):

| Prueba | Archivo | Resultado |
|---|---|---|
| Venta en efectivo, idempotencia, concurrencia, permisos | `backend/verify-cash-api.mjs` | Exit 0 (requiere copia con la aserción de versión ajustada a 1[68]; el repo exige 18) |
| Autenticación y sesiones | `backend/run-auth-test.mjs` | Exit 0 (mismo ajuste) |
| Ventas concurrentes | `backend/run-concurrent-sales.mjs` | Exit 0 (mismo ajuste) |
| Consultas por evento | `backend/verify-event-queries.mjs` | Exit 0 (mismo ajuste) |
| Ajuste de stock de punta a punta, carrera, historial, conciliación | `backend/verify-stock-adjustment.mjs` | Exit 0 |
| Clientes y proveedores: permisos, validaciones, duplicados, idempotencia, auditoría | `backend/verify-catalog-write.mjs` | Exit 0 |
| Productos y precios por evento | `backend/verify-products-prices.mjs` | Exit 0 |
| Modelos de importación y mapeo de encabezados | `backend/verify-import-models.mjs` | Exit 0 |
| Motor de clasificación de importación de inventario | `backend/verify-import-engine.mjs` | Exit 0 |
| Redondeo de cantidades frente a PostgreSQL | script de auditoría (20 000 casos) | 0 diferencias |
| Conciliación de solo lectura | `database/verificacion_conciliacion.sql` | 0 filas sobre datos de prueba |
| Tipos estrictos | `tsc --strict` sobre módulos tocados | Exit 0 |

La conciliación se validó también con una alteración controlada dentro de una transacción revertida: detectó los cuatro controles esperados.

## 3. Lo no verificado

- **PostgreSQL 18** (la versión de Juan): ninguna prueba de la cadena se corrió ahí. Prioridad alta.
- **Interfaz visual y navegador**: ninguna pantalla de las propuestas se abrió en un navegador real.
- **Importación con archivos reales**: los archivos de ejemplo recibidos tienen datos de terceros y no se usaron como datos. Solo se usó la estructura de sus encabezados.
- **Migración v0.6 sobre datos existentes**: probada sobre base vacía. Falta sobre la base de Juan, donde puede haber proveedores con RUT repetido (el índice único fallaría de forma segura).

## 4. Decisiones aprobadas por el titular (2 de diciembre)

1. Migración v0.6 de clientes: aprobada.
2. Productos: la importación crea, modifica y quita. Quitar = dar de baja (INACTIVO), nunca borrar.
3. IVA: el precio de venta incluye IVA. Cada producto tiene su tasa (22 por defecto; 0, 10 o 22). El cobro no cambió.
4. Stock por evento; todo movimiento de mercadería queda en el reporte de movimientos.
5. Proveedores: razón social, RUT, dirección, email y contacto obligatorios.
6. Ajuste de stock como operación propia: aprobada.
7. Especificación visual del inicio de sesión y selector de eventos: aprobada (violeta de la directiva, objeto con módulos conectados, fondo neutro sin imagen).

## 5. Decisiones pendientes del titular

1. Confirmar la hipótesis de la fecha: los datos de demostración crean el evento con `starts_at = now()`. Confirmar qué ve el titular y de dónde sale.
2. Aprobar o rechazar la migración de fecha de inicio y fin del evento. **No aplicar sin aprobación.**
3. Modelo de cuentas por medio de pago para el arqueo.
4. Si la recepción de mercadería genera obligaciones con proveedores.
5. Nombre definitivo de More Price Intelligence.

## 6. Prioridades para Codex

1. **Verificar la cadena en PostgreSQL 18** con los comandos de la sección 2, sin ajustes. Registrar el resultado real.
2. **Reproducir los errores de importación** antes de cambiar validaciones:
   - 999 rechazados con "Modelo de productos". Hipótesis: el modelo de productos no trae columna de cantidad y se evalúa con el circuito de stock.
   - Límite de 1.000 filas y 40 columnas: no aparece en el código del branch de Codex. Puede estar en la versión desplegada.
   - Botón de importación sin respuesta tras un error.
3. **Migración v0.6 sobre la base de Juan**: revisar duplicados de RUT antes de aplicar.
4. **Implementar la especificación visual** (`docs/ESPECIFICACION_VISUAL_LOGIN_SELECTOR.md`) sobre `public/`, con pruebas de navegador en tres tamaños y capturas en `docs/evidencia/`.
5. **Punto de venta con historial y detalle** (fase 2 del tablero): el precio histórico ya está en `sale_items.unit_price`.
6. **Recepción de mercadería** (fase 5): solo después de definir las decisiones 3 y 4 de la sección 5.

## 7. Qué no tocar

- Migraciones v0.1 a v0.6 ya aplicadas. Los cambios nuevos van en migraciones nuevas.
- Las etiquetas `v0.1.0-local-verificada` y `v0.1.1-local-verificada`.
- `main` directamente: integrar por pull request.
- El diseño PoolXParty y los datos reales de Noche en la Rambla y PoolXParty.
- La lógica de cobro en efectivo: el precio ya incluye IVA.

## 8. Riesgos conocidos

- La validación de precios y cantidades usa `units()` de `cash-sale.ts`: rechaza negativos y más de la escala permitida.
- El limitador de login vive en memoria del proceso: en Vercel no es global. Pendiente de diseño (ver `docs/TAREAS_CODEX_20261129.md`).
- Las escrituras de catálogo usan bloqueo por clave de idempotencia (`pg_advisory_xact_lock`). Verificar el comportamiento bajo carga real.

## 9. Seguridad

- El repositorio es público. No subir credenciales, contraseñas, datos personales de terceros ni archivos de configuración con valores reales.
- Las contraseñas de las pruebas se generan en cada corrida. La contraseña de clúster de Claude fue local, de un entorno aislado, y no debe reutilizarse.
