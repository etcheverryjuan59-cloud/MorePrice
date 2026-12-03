# Handoff de Claude para Codex — 2026-12-03

Este documento traspasa el trabajo de Claude a Codex. Codex debe leerlo antes de intervenir y, al integrar, enlazarlo desde `docs/HANDOFF.md`.

**Cómo retomar.** Claude verificó los casos de la sección 2 en PG16.15. Codex ya documentó verificaciones locales en PG18.7 y de navegador en Preview en el [PR #14](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/14). El [tablero actualizado](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/c6996bd/docs/TASK_BOARD.md) contiene los ensayos posteriores con los archivos confirmados por el titular.

## 1. Cadena de PR y orden de integración

GitHub mostraba 14 PR abiertos al revisar este handoff. Cada PR funcional apunta a la rama del anterior, salvo #6, que apunta a main. Antes de integrar cada uno, verificar su base y el diff efectivo, especialmente si se usó squash o cambió el commit base.

| PR | Rama | Base del PR | Alcance |
|---|---|---|---|
| [#6](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/6) | `claude/importacion-inventario` | `main` | Clasificación de inventario |
| [#7](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/7) | `codex/importacion-validacion` | `claude/importacion-inventario` | Mapeo y validación |
| [#8](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/8) | `codex/importacion-archivos` | `codex/importacion-validacion` | Lector de archivos e interfaz |
| [#9](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/9) | `claude/modelos-importacion` | `codex/importacion-archivos` | Modelos por sector |
| [#10](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/10) | `claude/clientes-iva` | `claude/modelos-importacion` | Clientes, proveedores e IVA |
| [#11](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/11) | `claude/ajuste-stock` | `claude/clientes-iva` | Ajustes de stock |
| [#12](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/12) | `claude/escritura-clientes-proveedores` | `claude/ajuste-stock` | Escritura de clientes y proveedores |
| [#13](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/13) | `claude/productos-precios` | `claude/escritura-clientes-proveedores` | Productos y precios |
| [#14](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/14) | `codex/punto-venta-iva` | `claude/productos-precios` | POS, IVA incluido y verificación en Preview |

Los cinco PR documentales apuntan a main. [#15](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/15) inicia el tablero y [#17](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/17) incorpora el mismo commit con el diagnóstico posterior. Revisarlos juntos para conservar la versión más reciente. [#16](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/16) revisa fechas, [#18](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/18) especifica login y selector, y [#19](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/19) contiene este relevo.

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

## 3. Evidencia posterior y cobertura pendiente

- **PG18.7 local.** #14 documenta clientes/proveedores, productos/precios, ajustes, consultas por evento, totales y permisos del rol restringido. Comparar el commit y el alcance con el cambio por integrar. La tabla de PG16 describe su propio entorno.
- **Preview.** #14 documenta el POS con IVA, cambio de precio, recuperación de una importación XLSX con un único movimiento y controles de acceso. v0.5/v0.6 ya se aplicaron en Neon Preview. Para otra base, comprobar primero versión y posibles RUT duplicados.
- **Importaciones.** #17 verificó 0 importables, 0 observadas y 999 rechazadas con el archivo de productos original, incluidos los motivos visibles de las filas 2–5. Verificó las nueve fronteras de 999/1000/1001 filas por 39/40/41 columnas. El archivo de stock original supera el máximo. En Edge, reelegirlo tras el error no disparó otra lectura. Falta confirmar el gesto del operador en la sesión original.
- **Interfaz de #18.** Pendientes la implementación, las capturas de escritorio, tableta y móvil y la prueba de movimiento reducido. En `f74b55d`, la revisión estática de `public/`, `backend/` y `api/` identificó login y cierre de sesión; no se identificó un flujo de recuperación de contraseña. Incluir ese enlace solo si existe un flujo operativo en la versión que se implemente.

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

1. **PG18.** Reutilizar la evidencia de #14 para el mismo código y entorno. Ejecutar las pruebas afectadas por cambios de base o integración y las que carezcan de resultado PG18 registrado.
2. **Importaciones.** Usar la evidencia de #17. Para el reintento de stock, distinguir entre el selector que no abre y la selección del mismo archivo que no inicia otra lectura. Conservar validaciones, historial e idempotencia.
3. **Migración v0.6.** Si la base objetivo aún la requiere, revisar primero el estado de migraciones y duplicados de RUT en lectura. Registrar únicamente el conteo agregado.
4. **Implementar #18 sobre `public/`.** Login blanco, acento violeta, módulos conectados con giro de 24 s, alternativa estática con movimiento reducido y formulario independiente. Selector con estado, énfasis de selección, fondo neutro y «Fecha por definir» cuando falte una fecha del organizador. Preservar autenticación y PoolXParty. Verificar en escritorio, tableta y móvil; guardar capturas sin datos privados en `docs/evidencia/`. Las decisiones de arqueo no bloquean esta tarea.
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
