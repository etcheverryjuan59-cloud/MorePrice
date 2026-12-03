# Tablero de evolución de More Price

**Corte del 2 de diciembre de 2026 · Prioridad inmediata: diagnóstico de importación.** Codex mantiene la evidencia técnica y Claude la referencia visual. Este tablero continúa [el de Claude en 5290770](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/5290770/docs/TASK_BOARD.md). La numeración de las fases mantiene esa continuidad. Claude puede preparar las propuestas visuales en paralelo con P0.

## Cómo leer el estado

**Verificado** exige un resultado reproducible con versión y alcance. **En PR** identifica trabajo publicado pendiente de integración. **Pendiente de reproducción** identifica una incidencia cuya secuencia original sigue abierta. **Pendiente de decisión** identifica una definición del titular. **Pendiente de implementación** identifica el incremento que falta. Las pruebas de una rama pueden verificar un comportamiento puntual aunque la funcionalidad siga en PR. En las tablas, la última columna especifica la prueba para cerrar el punto. Si ya hay evidencia, se cita expresamente. Actualizar la fila con commit, entorno, resultado y limitaciones después de cada intervención.

## Fase 0 · Línea de base y coordinación

| ID / prioridad | Responsable | Estado | Dependencia y aceptación | Evidencia |
|---|---|---|---|---|
| BASE-01 · P0 · Identificar versiones | Codex | Verificado | Distinguir estable, trabajo abierto y versión probada | `main` en `ad18912`, último merge #5. Diagnóstico sobre `f74b55d` de #14. GitHub mostraba 17 ramas antes de abrir la de este tablero. |
| BASE-02 · P1 · Referencia y respaldo | Codex + Claude | Pendiente de implementación | Antes de cambios funcionales, vincular respaldo recuperable y capturas actuales de login, selector, POS y tres paneles PoolXParty | Hay evidencia anterior en [estado del proyecto](../PROJECT_STATE.md). Falta el conjunto de referencia de esta etapa. |

**Ramas y PR al iniciar.** [#1–#5 en el historial](https://github.com/etcheverryjuan59-cloud/MorePrice/pulls?q=is%3Apr+is%3Aclosed). Abiertos: [#6 núcleo](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/6), [#7 mapeo](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/7), [#8 lectura e interfaz](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/8), [#9 modelos](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/9), [#10 migración v0.6](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/10), [#11 ajustes](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/11), [#12 clientes y proveedores](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/12), [#13 productos y precios](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/13) y [#14 POS e IVA](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/14). Revisar bases y dependencias antes de integrar. Las ramas documentales de Claude son `claude/task-board` y [`claude/revision-directiva`](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/edc7cd5/docs/REVISION_DIRECTIVA_20261202.md).

**Actualización al publicar.** El tablero original está en el [PR #15](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/15) y la revisión de fechas en el [PR #16](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/16), ambos abiertos. El [PR #17](https://github.com/etcheverryjuan59-cloud/MorePrice/pull/17) parte del commit exacto de #15, contiene su historial y actualiza el mismo archivo. El titular conserva la decisión de integración y priorización de fases.

**Evidencia previa.** #12 y #13 documentan PG16. #14 registra pruebas locales en PG18.7 y un circuito en Preview con stock final 12,500 y un movimiento tras recuperar una respuesta perdida. Ese ensayo recargaba la página. La [memoria maestra](MEMORIA%20MAESTRA.md), [las reglas](../AGENTS.md), [la hoja de ruta](../ROADMAP.md), [el historial](../CHANGELOG.md) y [el relevo de #14](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/docs/HANDOFF.md) conservan las decisiones y los antecedentes. Producción queda fuera de esta verificación.

## Fase 1 · P0 de importaciones

| ID | Responsable | Estado | Dependencias y cierre |
|---|---|---|---|
| IMP-001 · Modelo de productos | Codex | Verificado (resultado visible) | Reproducidos el conteo y los motivos visibles de las filas 2–5 con el archivo confirmado. La captura identifica el campo de precio; la selección original de los demás campos y el catálogo exacto quedan abiertos. |
| IMP-002 · Modelo de stock | Codex | Pendiente de reproducción original | Captura de Preview: error de límite y selector visibles antes del mapeo. Falta confirmar qué hizo el operador después del mensaje y si reeligió el mismo archivo. |
| IMP-003 · Límite por hoja | Codex | Verificado | Nueve combinaciones ejecutadas en el lector XLSX de #14. Alcance local, hasta el mapeo. |
| IMP-004 · Corrección y regresión | Codex | Pendiente de implementación | Depende de documentar causa y evidencia del caso correspondiente. Probar reintentos después de éxito y error, progreso parcial visible, idempotencia por fila, conciliación y ausencia de filas adicionales en base de pruebas. |

### IMP-001 · Qué explica las 999 rechazadas

**Reporte manual:** 0 importables, 0 observables, 999 rechazadas, SKU vacío, cantidad y precio inválidos, producto nuevo sin descripción y código «IMP 01». El titular aportó ambos archivos como los utilizados. Sus SHA-256 coinciden con los ejemplares ya ensayados. Se trabajó en lectura, con Node 24.22.3, sobre las funciones reales [extractDocument](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/backend/import-document.ts) y [mapImportTable / classifyImport](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/backend/import-engine.ts). Las consultas de catálogo se sustituyeron por un catálogo vacío de prueba.

- `ModeloProductos1.xlsx`, SHA-256 `0a1234d8cd19ceb6e50fad4408d341ff2acf441fa3526af52c1171d1a574c602`. Hoja1 declara A1:P1000. Bajo los títulos hay 8 filas con valores y 991 vacías. El lector conserva las filas vacías del rango. Hay columnas Código, Código 2, Descripción, Nombre y Usa Stock, pero falta una columna de cantidad. El formulario de inventario pide código y cantidad para ingresar stock.
- Para repetir, extraer Hoja1, tomar la primera fila como títulos y pasar las otras 999 al mapeador. Con SKU = Código, cantidad = Usa Stock, nombre = Descripción y precio = Precio se obtuvo **0 / 0 / 999**. Con SKU = Código, cantidad = Descripción, precio = Moneda y nombre sin asignar se obtuvo el mismo conteo y los cuatro códigos reportados. Estos mapeos son experimentales. La celda literal «IMP 01» no apareció en la extracción de esta copia.
- **Contraste con la captura original de productos.** El selector «Precio informativo» muestra «Precio incluye IVA», cuyos primeros valores son «Si», «No», «No». El código literal del archivo en las filas 2–4 es `IMP_01`, `IMP_02`, `IMP_03`. Repetición en Hoja1 con Código → SKU, Usa Stock → cantidad, Nombre → descripción y Precio incluye IVA → precio, con catálogo vacío de prueba: **0 importables, 0 observadas, 999 rechazadas**. En filas 2–4 coinciden CANTIDAD_INVALIDA, PRODUCTO_NUEVO_SIN_DESCRIPCION y PRECIO_INVALIDO; en fila 5 coinciden SKU_VACIO y CANTIDAD_INVALIDA. La captura confirma el mapeo de precio. Las otras asignaciones son una combinación reproducible compatible con la pantalla. «Confirmar ingresos» aparece deshabilitado con cero filas importables.
- Control sintético **S-PROD-999**: XLSX con títulos Código, Cantidad, Precio y Descripción. Fila 2 = `["IMP 01","x","x",""]`; otras 998 filas con cuatro cadenas vacías. Con mapeo homónimo y catálogo vacío, resultado **0 / 0 / 999**. La fila 2 conserva el espacio en IMP 01 y devuelve CANTIDAD_INVALIDA, PRODUCTO_NUEVO_SIN_DESCRIPCION y PRECIO_INVALIDO. Las demás devuelven SKU_VACIO y CANTIDAD_INVALIDA. Un precio inválido aporta una observación que también se muestra al rechazar la fila por otro motivo.

### IMP-002 · Qué ocurrió al cargar stock

`Modelo_Importacion_Stock.xlsx`, SHA-256 `e285f09b699fb26aceb9f9dda0e157126e41f61170483ed1eaf3e38ead6617dc`. Worksheet1 declara A1:F12317. El lector devuelve «Máximo 1000 filas y 40 columnas por hoja» antes de ofrecer mapeo. Esto reproduce el error de lectura del archivo confirmado por el titular. El estado del botón se evalúa por separado.

**Evidencia visual de la sesión reportada (2/12/2026).** En Inventario de Noche en la Rambla, el diálogo «Importar inventario» muestra `Modelo_Importacion_Stock.xlsx` junto a «Elegir archivo» y el mensaje «Máximo 1000 filas y 40 columnas por hoja». Los únicos controles visibles dentro del diálogo son «Elegir archivo» y «Cerrar». La captura sitúa el incidente antes del mapeo y confirma que el nombre y el error coinciden con el ensayo local. El archivo aportado coincide por huella con el ensayo local. La captura no muestra la acción posterior al error. Se registra la observación en texto para preservar la privacidad de la captura.

**Reproducción local en Edge.** Abrir [openImport](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/public/import.js), seleccionar la copia de stock, esperar el mensaje y volver a seleccionar el mismo archivo sin recargar. El contador de extracciones permaneció en **1**. El campo conserva la selección y el manejador escucha únicamente `change`. Al elegir otro XLSX válido de dos columnas («Codigo», «Cantidad», una fila «001», «2,5»), hubo una segunda extracción y se habilitó el mapeo. Se reprodujo la falta de respuesta para **ese reintento**, sin acreditar que fuera el control exacto de la sesión original.

**Control de recuperación.** En esa misma pestaña, asignar las dos columnas y confirmar. Con una API de prueba que falla en el primer ingreso y responde en el segundo, «Recuperar y continuar» quedó habilitado, terminó sin recargar y reutilizó la misma clave en las dos llamadas. Después del éxito se reabrió el importador y se leyó el archivo válido por tercera vez en el contador global. Se ejecutaron la interfaz, el extractor y el clasificador reales; las respuestas de catálogo y escritura se simularon. La persistencia y los totales en base corresponden al ensayo anterior de #14.

### IMP-003 · Resultado de los nueve límites

**S-LIM:** generar una hoja XLSX por combinación. Primera fila con encabezados consecutivos C0…Cn; cada fila de datos contiene un SKU distinto en C0 y «1» en C1. Ejecutar extractDocument y, para las hojas aceptadas, mapImportTable con C0 como código y C1 como cantidad. El encabezado se suma a las filas de datos.

| Filas de datos | 39 columnas | 40 columnas | 41 columnas |
|---:|---|---|---|
| 999 | Aceptó 999 | Aceptó 999 | Rechazó |
| 1.000 | Aceptó 1.000 | Aceptó 1.000 | Rechazó |
| 1.001 | Rechazó | Rechazó | Rechazó |

Los cinco rechazos devolvieron el mismo mensaje de máximo por hoja. El [lector](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/backend/import-worker.mjs) mide el rango declarado, incluido el encabezado. Separadamente, la [ruta de vista previa](https://github.com/etcheverryjuan59-cloud/MorePrice/blob/f74b55d/backend/import-http.ts) comprueba hasta 1.000 filas de datos y 40 títulos. Esta última comprobación se revisó en código. La matriz no efectuó confirmaciones ni escrituras.

## Fase 1 · Cronología

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| TEM-01 · P1 · Origen y fecha del evento | Codex | Pendiente de decisión | Contrastar alta, inicio y fin con el origen del registro y confirmar cualquier migración. La revisión de Claude encontró `now()` en semillas de demostración. Falta identificar el registro visto por el titular. Conservar el 25/11/2026 cuando sea histórico. |
| TEM-02 · P1 · Línea temporal | Codex | Pendiente de implementación | Tras TEM-01, comprobar creación, edición, venta, cobro, movimiento, importación, cambios de usuario y generación de reportes con instantes UTC y presentación es-UY en America/Montevideo. Registrar casos a las 23:59 y 00:01 locales, filtros, reporte diario y arqueo en días distintos. |

## Fase 2 · Punto de venta

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| POS-01 · P1 · Venta rápida táctil | Claude (interfaz), Codex (integración) | Pendiente de implementación | Preservar catálogo con fotos, cantidades, pedido, total, pago y confirmación como vista predeterminada al incorporar historial. Aceptar con venta completa en móvil y escritorio. |
| POS-02 · P1 · IVA incluido | Codex | En PR | #14 registra pedido mixto de 282 = 250 neto + 32 IVA. Precio cambiado exige reconfirmación. Verificar integración tras #13. No equivale a facturación fiscal. |
| POS-03 · P1 · Historial y detalle | Codex (API), Claude (vista) | Pendiente de implementación | Tras TEM-02, listar todas las ventas paginadas y filtrar por fecha, venta, ticket, SKU/producto, operador, medio, estado, evento y caja/barra. Con dos ventas del mismo artículo a precios distintos, comprobar cantidades, descuentos, total, pago, referencia, precio histórico y vínculos a stock, caja, reverso y comprobante. |
| POS-04 · P2 · Comprobantes y análisis | Codex + Claude | Pendiente de implementación | Tras POS-03, visualizar, descargar e imprimir tickets con QR autorizado. Excel, CSV y PDF deben respetar los filtros y cuadrar con cantidad, unidades, total, ticket promedio, productos, horarios, medios, operadores, devoluciones y anuladas. |

## Fase 3 · Inventario

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| INV-01 · P1 · Mapeo y modalidades | Codex | Pendiente de implementación | Tras IMP-001/002/003, probar alias, encabezados ambiguos, corrección manual, ceros iniciales y decimales locales. Catálogo admite alta, edición y baja lógica sin exigir cantidad; stock inicial, reposición y ajuste muestran sus efectos antes de confirmar. Bases parciales #7–#13. |
| INV-02 · P2 · Lotes grandes | Codex | Pendiente de implementación | Tras IMP-004, procesar 10.000 filas con progreso, reanudación y reporte descargable por fila y causa. Comparar confirmadas, rechazadas y movimientos antes/después de interrupción, duplicado y reintento. |
| INV-03 · P1 · Ajustes, catálogo y precios | Codex | En PR | #11 y #13. Verificar cantidad anterior/posterior, motivo, responsable y operación por evento. Un ajuste concurrente conserva stock válido y el cambio de precio respeta ventas anteriores. |
| INV-04 · P2 · Ficha, fotos, búsqueda y exportación | Codex (datos), Claude (vista) | Pendiente de implementación | Tras INV-03, persistir fotos, ficha general y ampliada. Buscar progresivamente por nombre parcial, SKU, código de barras, categoría o proveedor con paginación. Validar miniatura, precio, stock y estado; cotejar resultados filtrados y completos en Excel, CSV y PDF. |

## Fase 4 · Finanzas, arqueo y auditoría

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| FIN-01 · P1 · Caja, cobros y movimientos | Claude (flujo), Codex (cuentas) | Pendiente de decisión | El titular debe confirmar agrupación y cuentas por medio. Partir de `accounts` y `operations`; presentar recorrido único de venta en efectivo, tarjeta, QR y banco, con pendientes de acreditación diferenciados. Preservar rutas e historial. |
| FIN-02 · P1 · Arqueo y conciliación | Codex | Pendiente de implementación | Tras FIN-01 y TEM-02: esperado físico = apertura + entradas de efectivo − salidas de efectivo; diferencia = contado − esperado. Probar retiro, devolución y cierre por caja, operador y día uruguayo. Conciliar por separado bruto electrónico, comisión, neto y acreditación; cotejar detalle y consolidado en PDF y Excel. |
| AUD-01 · P1 · Trazabilidad consultable | Codex (consulta), Claude (vista) | Pendiente de implementación | Desde una venta, reposición, ajuste o reverso, llegar a operación, fecha, evento, usuario, motivo y estado anterior/posterior. Reconstruir saldo y exportar el historial con filtros. Bases parciales #3–#5 y #9–#13. Contabilidad formal de partida doble fuera de esta etapa. |

## Fase 5 · Proveedores y clientes

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| CAT-01 · P1 · Altas y cambios auditados | Codex | En PR | #10 y #12. Alta, modificación, baja lógica, permisos, idempotencia y duplicados. Mantener la regla documentada de campos obligatorios en importación de proveedores; distinguirla de la ficha manual y de cliente opcional en barra. |
| CAT-02 · P2 · Catálogo por proveedor y recepción | Codex + Claude | Pendiente de implementación | Tras CAT-01 e INV-01, vincular artículo, proveedor y costo histórico; comparar ofertas. Importar catálogo desde proveedor o inventario; solo una recepción confirmada aumenta stock y registra costo. Probar venta con y sin cliente. |
| CAT-03 · P2 · Obligaciones a proveedores | Codex | Pendiente de decisión | Titular define si la recepción origina obligación y en qué cuenta. Documentar ejemplo de recepción y pago antes de implementar. |

## Fase 6 · Experiencia visual

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| VIS-01 · P1 · Login blanco | Claude | Pendiente de implementación | Proponer objeto original de More Price con rotación lenta de 360°, carga independiente y alternativa estática. Validar foco, teclado, procesamiento, errores y recuperación si está disponible; medir carga y acceso en móvil. |
| VIS-02 · P1 · Selector de eventos | Claude | Pendiente de implementación | Tras VIS-01, distinguir activos, programados y finalizados; mostrar imagen, ubicación y fecha. Seleccionar Noche en la Rambla conserva sus datos y conduce al evento correcto. |
| VIS-03 · P2 · Resumen PoolXParty | Claude | Pendiente de implementación | Con BASE-02, comparar capturas conservando banner, fotografías, iconos, logos, verde/púrpura, tipografía, tarjetas y distribución. Añadir luz o profundidad sutil y revelar el logo original una vez al entrar. |
| VIS-04 · P2 · Movimiento reutilizable | Claude | Pendiente de implementación | Con VIS-03, animar ventas del evento, ventas por producto, cobros y contadores desde cero en la entrada y desde el dato anterior al actualizar. Verificar escalas e importes exactos, carga móvil y alternativa con movimiento reducido. |

## Fase 7 · More Price Intelligence

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| INT-01 · P2 · Análisis integrado | Codex (reglas), Claude (presentación) | Pendiente de implementación | Tras POS-03, INV-03, FIN-02 y CAT-02, cruzar ventas, caja, inventario y proveedores por período/evento. Entregar una alerta de reposición y un análisis de margen con fórmula, costos históricos, registros de origen y tratamiento de datos faltantes. Reconciliar con los reportes de origen. |
| INT-02 · P2 · Nombre definitivo | Claude | Pendiente de decisión | Presentar la denominación al titular y registrar su decisión. |

## Fase 8 · Seguridad, pruebas y entrega

| ID / prioridad | Responsable | Estado | Dependencia, aceptación y evidencia |
|---|---|---|---|
| SEG-01 · P1 · Permisos y acceso externo | Codex | Pendiente de implementación | Contrastar perfiles propuestos con roles reales. Probar permisos en servidor por rol, evento y operación, lectura restringida y sesión vencida. QR de acceso abre HTTPS y exige autenticación; verificar con teléfono por datos móviles. Ver antecedentes en #2 y #14. |
| QA-01 · P1 · Regresión integrada | Codex (funcional), Claude (visual) | Pendiente de implementación | Tras integración de cada fase, probar dos operadores/dispositivos, stock concurrente, desconexión, reintento y saldo conciliado; comparar pantallas, teclado, movimiento reducido y tiempos con BASE-02. Registrar commit, entorno, pasos y resultado por caso en local y Preview antes de proponer producción. |

**Próxima evidencia P0:** identificar el gesto posterior al error de stock y, si están disponibles, los selectores de cantidad y descripción de la sesión de productos. Los archivos y el resultado visible de productos ya están contrastados.
