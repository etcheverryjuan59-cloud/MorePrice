# Tablero de tareas — Directriz del 2 de diciembre de 2026

Este tablero registra el estado real de cada punto de la directriz. Un punto solo figura como **Hecho** cuando está verificado y su PR está integrado.

Estados: **Hecho** (verificado), **En PR** (implementado, esperando revisión o integración), **Pendiente de decisión** (requiere aprobación del titular), **Pendiente de reproducción** (Codex debe reproducir el error antes de cambiar nada), **Pendiente** (no iniciado).

Dueños: **Codex** (arquitectura, backend, datos, pruebas), **Claude** (diseño, experiencia, revisión funcional).

## Cadena de PR pendiente de integración

| PR | Rama | Contenido | Estado |
|---|---|---|---|
| #7 | `codex/importacion-archivos` | Lectura de XLS, XLSX y PDF, vista previa | En PR (Codex) |
| #9 | `claude/modelos-importacion` | Modelos de importación por sector y reporte de movimientos | En PR |
| #10 | `claude/clientes-iva` | Migración v0.6: clientes, proveedores, IVA | En PR |
| #11 | `claude/ajuste-stock` | Ajuste de stock como operación propia | En PR |
| #12 | `claude/escritura-clientes-proveedores` | Escritura de clientes y proveedores con auditoría | En PR |
| #13 | `claude/productos-precios` | Escritura de productos y precios por evento | En PR |
| — | `claude/revision-directiva` | Revisión de la directiva y hallazgo de fechas | Rama sin PR |
| — | `claude/task-board` | Este tablero | Rama sin PR |

Verificación de la cadena: todo lo probado está verificado en PostgreSQL 16.15 con Node 24.22.3. **Ninguna pieza fue verificada en PostgreSQL 18**, la versión de la máquina del titular.

## Fase 0 — Diagnóstico y respaldo

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Identificar versión funcional y estado del repo | Claude | Hecho | Revisión en `docs/REVISION_DIRECTIVA_20261202.md` |
| Capturas de interfaces actuales y respaldo de datos | Codex | Pendiente | Requiere acceso a la máquina del titular |
| Documentar errores y funcionalidades incompletas | Claude | En PR | Incluido en este tablero y en la revisión |

## Fase 1 — Integridad temporal y correcciones críticas

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Fecha de creación del evento usa `now()` en datos de demostración | Codex | Pendiente de decisión | Hipótesis del 25 de noviembre. Confirmar con el titular |
| Migración para fecha de inicio y fin del evento | Codex | Pendiente de decisión | Requiere aprobación |
| Zona horaria `America/Montevideo` y formato `es-UY` en la interfaz | Codex | Pendiente | El código ya usa esa zona en `public/views.js`; falta verificar en la pantalla |
| Límites de los reportes diarios y arqueos por día de Uruguay | Codex | Pendiente | Depende de la fase 4 |
| Error de importación: 999 rechazados con "Modelo de productos" | Codex | Pendiente de reproducción | Hipótesis: el modelo de productos no trae columna de cantidad y se evalúa con el circuito de stock |
| Límite de 1.000 filas y 40 columnas | Codex | Pendiente de reproducción | No aparece en el código del branch de Codex; puede estar en la versión desplegada |
| Botón de importación sin respuesta tras un error | Codex | Pendiente de reproducción | Reproducir antes de cambiar |
| Estados bloqueados de botones | Codex | Pendiente de reproducción | Reproducir antes de cambiar |

## Fase 2 — Punto de venta

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Preservar la venta rápida | Claude | Pendiente | Ninguna pantalla de venta fue modificada |
| Historial completo de ventas con paginación | Codex (API), Claude (vista) | Pendiente | Requiere endpoint de listado |
| Detalle de una venta con precio histórico, inventario, caja y cobro | Codex | Pendiente | Los datos ya existen (`sale_items.unit_price`) |
| Filtros por fecha, número, producto, SKU, pago, operador, estado | Codex | Pendiente | |
| Tickets y comprobantes | Codex (datos), Claude (diseño) | Pendiente | No presentar como comprobante fiscal |
| Exportación a Excel, CSV y PDF respetando filtros | Codex | Pendiente | |
| Reportes: ticket promedio, horarios, medios de pago, operadores, anuladas | Codex | Pendiente | |

## Fase 3 — Inventario

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Corrección de la importación (ver fase 1) | Codex | Pendiente de reproducción | |
| Asignación inteligente de columnas con sinónimos | Codex | Pendiente | Base en `backend/import-models.ts` (PR #9) |
| Modalidades: catálogo, stock inicial, reposición, ajuste | Codex | En PR (parcial) | Ajuste: PR #11. Reposición: existente. Catálogo: PR #13 |
| Procesamiento por lotes para 10.000 filas | Codex | Pendiente | Depende de reproducir el límite |
| Recuperación ante errores y reintentos sin duplicar | Codex | Pendiente | |
| Informe descargable de rechazados | Codex | Pendiente | |
| Ficha de producto: datos generales e información ampliada | Codex (API), Claude (vista) | En PR (API) | Escritura de productos en PR #13 |
| Fotografías persistentes | Codex | Pendiente | Requiere almacenamiento |
| Buscador predictivo con búsqueda desde el backend | Codex (API), Claude (vista) | Pendiente | |
| Exportación de inventario | Codex | Pendiente | |
| Ajustes de stock con trazabilidad completa | Codex | En PR | PR #11 |

## Fase 4 — Finanzas

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Separar caja física, tarjetas, QR, pendientes de acreditación, bancos | Codex | Pendiente de decisión | Requiere modelo de cuentas por medio de pago |
| Arqueo: saldo esperado y diferencia de caja | Codex | Pendiente | Fórmula definida en la directiva |
| Conciliación electrónica (comisiones, acreditación) | Codex | Pendiente | Requiere datos del proveedor de pagos |
| Reportes PDF y Excel con detalle y consolidado | Codex | Pendiente | |
| Reorganizar Caja, cobros y Movimientos | Claude (propuesta), Codex (implementación) | Pendiente de decisión | No eliminar rutas ni registros |
| Contabilidad formal de partida doble | — | Fuera de alcance | Se decide más adelante |

## Fase 5 — Proveedores y clientes

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Escritura de clientes con auditoría | Codex | En PR | PR #12 |
| Escritura de proveedores con razón social, RUT, dirección, email y contacto | Codex | En PR | PR #12 |
| Catálogo por proveedor con costos y comparación | Codex | Pendiente | Requiere tabla de relación producto-proveedor |
| Recepción de mercadería que aumenta stock y registra costo | Codex | Pendiente | Separada de la importación de catálogo |
| Clientes opcionales en ventas de barra | Codex | Pendiente | |

## Fase 6 — Evolución visual

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Especificación del inicio de sesión | Claude | Pendiente | Para revisión del titular antes de implementar |
| Objeto tridimensional del inicio de sesión | Claude | Pendiente | Probar CSS 3D o SVG antes que WebGL. Carga independiente |
| Selector de eventos | Claude | Pendiente | Sin modificar datos de Noche en la Rambla |
| Animaciones del banner de PoolXParty | Claude | Pendiente | Diseño aprobado: conservar composición y colores |
| Gráficas y contadores animados | Claude | Pendiente | Sin alterar valores ni escalas |
| Microinteracciones con propósito | Claude | Pendiente | Respetar `prefers-reduced-motion` |

## Fase 7 — More Price Intelligence

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Análisis comercial e inventario | Codex | Pendiente | Empezar con consultas y reglas deterministas |
| Análisis de proveedores y financiero | Codex | Pendiente | Requiere costos históricos |
| Recomendaciones con origen verificable | Codex | Pendiente | |
| Nombre definitivo | Titular | Pendiente de decisión | Nombre provisional |

## Transversal

| Punto | Dueño | Estado | Nota |
|---|---|---|---|
| Comprobantes y tickets virtuales con QR | Codex (datos), Claude (diseño) | Pendiente | |
| Sistema de animaciones reutilizable | Claude | Pendiente | |
| Fase 8: pruebas funcionales, rendimiento, multiusuario, móvil | Ambos | Pendiente | |

## Decisiones pendientes del titular

1. Confirmar la hipótesis de la fecha del evento y su origen real.
2. Aprobar la migración de fecha de inicio y fin del evento.
3. Aprobar el tablero y la prioridad de fases.
4. Definir el modelo de cuentas por medio de pago para el arqueo.
5. Definir si la recepción de mercadería crea obligaciones con proveedores.
6. Nombre definitivo de More Price Intelligence.
