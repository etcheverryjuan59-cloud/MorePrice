# Especificación visual del interior de More Price

**Estado: propuesta para revisión del titular y posterior implementación de Codex.** Referencia funcional: `codex/punto-venta-iva`, commit [cf1d1a5](https://github.com/etcheverryjuan59-cloud/MorePrice/commit/cf1d1a53ed72ef33237a29e8b8a47a7c4ad5f22e). Esta entrega continúa el relevamiento comunicado por Claude. Las composiciones son reconstrucciones de Codex. Los nombres comerciales, importes, operaciones y horas de las maquetas son ejemplos ficticios.

## Qué se observó y qué se propone

El [acceso aprobado](evidencia/acceso-selector/) y la [auditoría de componentes](AUDITORIA_COMPONENTES_UX.md) son evidencia previa. Claude informó haber observado con datos simulados un CTA de POS dominante en tareas administrativas, el botón de cobro fuera del área visible con teclado, IVA con cuatro decimales, errores de columnas bajo el pliegue y falta de retorno explícito al resumen. Su sesión no dejó los archivos de diseño disponibles aquí. No se atribuyen a la aplicación los saldos incongruentes de aquel render.

Revisión estática: `public/pool.js` suma saldos de cuentas por moneda y vincula las tarjetas con filtros; `backend/catalog-http.ts` restringe las cuentas del catálogo a efectivo activo. Si se amplía ese conjunto, rotular «Saldo de las cuentas» o separar por tipo y moneda. `public/views.js` contiene las listas y el detalle con venta, cobros, caja e inventario. `public/app.js` presenta el banner con `startsAt` y conserva la clave de una venta pendiente. El selector del PR #22 ya aplica el criterio de procedencia de fecha. `public/import.js` ya ofrece muestras, grupos y descarte de vista previa obsoleta. La propuesta reorganiza esas capacidades.

## Dirección visual y composiciones

Marco oscuro estable, monograma violeta de More Price, identidad del evento y ruta «Mis eventos › evento › sección». Mantener banner, fotos y composición de tres paneles del Resumen. Resumen y POS conservan superficies oscuras. Inventario, reposición, Caja, Movimientos y Usuarios comienzan en claro y siguen la preferencia oscura del dispositivo. La navegación conserva su posición al cambiar de superficie. Acotar reglas de `.panel`, `.metric`, tablas y diálogos al módulo o tema antes de introducir nuevos colores. Un detalle de cobro abierto desde Caja hereda el tema de Caja.

| Maqueta anotada | Qué debe poder señalar el titular |
|---|---|
| [01 · Resumen de escritorio](diseno/interfaz-general/01-resumen-escritorio.png) | Dónde termina la identidad de la plataforma, qué evento está abierto y desde qué importe se entra a Caja. |
| [02 · POS móvil](diseno/interfaz-general/02-pos-movil.png) | Dónde tocar para cobrar dos Fernet por UYU 500 con el teclado abierto. |
| [03 · Reposición móvil](diseno/interfaz-general/03-reposicion-movil.png) | Cómo volver a la columna que muestra «Sí · No · No» y por qué las 991 filas vacías forman parte de las 999 rechazadas. |
| [04 · Caja clara](diseno/interfaz-general/04-caja-escritorio.png) · [variante oscura](diseno/interfaz-general/04b-caja-escritorio-oscuro.png) | Cómo llegar desde UYU 1.130 al movimiento de UYU 500 y regresar conservando el contexto. |

Las [fuentes editables](diseno/interfaz-general/fuentes/) se abren como HTML en una copia del repo y usan las imágenes originales de `public/pool/`. Las etiquetas y notas exteriores son anotaciones de revisión. El teclado móvil es una representación para acordar la distribución. Las maquetas son estáticas; el comportamiento descrito abajo es criterio para la futura app.

## Fichas de pantalla

| Pantalla y usuario | Pregunta y orden de lectura | Escritorio y móvil | Aceptación |
|---|---|---|---|
| Resumen · organizador | ¿Qué pasó en mi evento? Evento y período → ventas → cobros → efectivo → alertas. Cada tarjeta tiene un enlace de destino explícito. | Conservar paneles, banner, fotografías y POS lateral. En móvil, indicadores y alertas antes de gráficos. | «Ver movimientos» desde saldo abre la cuenta y la moneda correctas. Una fecha sin procedencia aparece como «Fecha por definir» también en banner y subtítulo. |
| Venta rápida · barra | ¿Qué voy a cobrar? Catálogo y búsqueda → unidades → total y medio → confirmación. Historial como acción secundaria. | Pedido lateral en escritorio. En móvil, barra de pedido y CTA sobre el teclado; reservar su altura en el contenido. Probar teclado abierto, cerrado y orientación horizontal. | Dos Fernet a UYU 250 dan UYU 500. Tras perder respuesta, «Consultar cobro» conserva la misma clave. «Nueva venta» aparece al obtener confirmación; «Ver detalle» requiere una operación accesible. |
| Inventario y reposición · administrador | ¿Qué hay y cuánto voy a sumar? Existencias → producto o «Reponer stock desde archivo» → vista previa → ingreso y movimiento. El lector puede consultar. | Tabla con producto, cantidad y acción. En móvil, nombre, stock y detalle como lista. La reposición conserva foco y selecciones al retroceder. | Al reponer dos unidades de agua mostrar 10 → 12 solo tras confirmación del servidor. Un reintento parcial conserva los ingresos ya confirmados. |
| Caja y cobros · administrador | ¿De dónde sale el importe? Cuenta, moneda y alcance → saldo → movimientos ordenados → operación, cobro y detalle. | Lista y detalle lateral en escritorio; en móvil, detalle de una operación con regreso explícito. Ocultar el CTA global de venta cuando distraiga de esta tarea. | La muestra encadena 0 + 250 = 250; 250 + 380 = 630; 630 + 500 = 1.130. El total de cambios del período se distingue del saldo actual. |
| Movimientos · operador autorizado | ¿Qué cambió, quién y por qué? Filtros de origen → fecha, operación, actor e importe → antes/cambio/después. | Tabla legible, importes alineados a la derecha. En móvil, resumen de movimiento y detalle desplegable. | Volver al origen restaura evento, período, filtro y foco. Las cantidades de mercadería y los importes monetarios llevan unidades distintas. |
| Usuarios y permisos · administrador autorizado | ¿A quién le doy qué acceso? Evento → correo → rol → resumen de asignación → guardar. | Formulario junto al listado en escritorio y antes del listado en móvil. El estado guardado identifica los tres datos. | Antes de enviar se lee «[correo] · [rol] · [evento]». Un rechazo del servidor conserva los campos. Los permisos efectivos siguen siendo los del backend. |

## Matriz de componentes y estados

| Componente / ubicación | Cambio y comportamiento | Verificación |
|---|---|---|
| Ruta y enlace de retorno / marco | Conservar origen, evento, período y filtro con navegación y URL; al volver, reponer foco en el indicador. | Probar enlace directo sin origen, atrás del navegador y regreso desde detalle. |
| CTA contextual / módulos | Venta: cobrar; inventario: reponer; caja: inspeccionar operación; usuarios: guardar acceso. El permiso condiciona la disponibilidad. | El operador identifica una acción principal y la ejecuta con teclado o toque. |
| Barra de cobro / POS | En edición: «Cobrar UYU 500 en efectivo». En curso: «Confirmando cobro…». Respuesta incierta: aviso en el pedido y «Consultar cobro». Confirmada: importe y «Nueva venta». | No duplicar pedidos, botones ni claves al redimensionar. Comprobar con teclado real en teléfono; un aviso nunca tapa el CTA. |
| Tarjetas y tablas / finanzas | Estado y moneda en texto; enlace visible; control acumulado de los movimientos que se muestran. Las cuentas y períodos del saldo deben figurar junto al importe. | Probar saldo previo distinto de cero, moneda diferente y período sin ventas. No sumar UYU y USD. |
| Asistente / reposición | Cinco etapas: archivo, hoja, columnas, vista previa, resultado. Mostrar nombre y mensaje de límite al leer. Cuando haya un error de mapeo, priorizar «Revisar columnas». Confirmación solo para las filas importables. | Reelección del mismo Excel tras corregirlo, precio Sí/No, muestra vacía, archivo válido y recuperación parcial. Volver un paso conserva la entrada; editar invalida la validación previa. |
| Formato / totales y detalles | Presentación monetaria en es-UY a dos decimales cuando haya fracción. Conservar precisión original para cálculo y conciliación; si se necesita, mostrarla en detalle. | Verificar que el comprobante y el total cobrado coincidan; no reconstruir el total sumando importes redondeados para pantalla. |
| Carga, vacío y error / listados | Mantener cabecera y filtros durante carga. Diferenciar «Todavía no hay ventas en este evento» de «No hay ventas para este período». Dato desconocido y cero tienen significado distinto. | Cambiar de período con teclado y con conexión lenta. Un error ofrece reintento conservando contexto, sin presentar una cifra anterior como actual. |

## Accesibilidad y rendimiento

Objetivos táctiles de 44 px como mínimo. En celular validar 320 y 390 px con teclado real, zoom al 200 %, barras del sistema y área segura inferior. Usar orden de foco coherente, nombres accesibles, encabezados de tabla y estado anunciado tras confirmar, sin leer toda la tabla. La ayuda de precio debe estar vinculada al selector. En claro y oscuro comprobar contraste de texto normal ≥ 4,5:1, y foco y controles ≥ 3:1 frente al fondo adyacente. El color acompaña al texto de estado. Los contrastes estimados por Claude son referencias de diseño, pendientes de medición en las pantallas implementadas.

Aplicar movimiento reducido a las transiciones nuevas. Conservar la tabla de errores diferida hasta que el usuario abra el detalle. Medir tiempo hasta CTA utilizable al abrir venta, inventario y caja, y al validar una hoja de 1.000 filas; comparar en el mismo equipo y con los mismos datos. Evitar montar dos pedidos independientes para escritorio y móvil.

## Plan de implementación: tres prioridades

1. **Barra de cobro móvil.** Cambios de presentación en `public/`. Reutilizar pedido, idempotencia y estados existentes. Validar pérdida de respuesta, consulta y confirmación con un solo movimiento.
2. **Reposición guiada.** Reordenar en `public/import.js` las cinco etapas y sus acciones. Mantener clasificación, límites y escritura del servidor. Separar visualmente las vacías sin descontarlas del total reportado.
3. **Recorrido del dinero.** Enlazar indicador, cuenta, lista y operación. Conservar filtros y retorno. Calcular el total de control en el cliente solo si el conjunto está completo y tiene igual moneda; cuando sea parcial, rotular «Subtotal visible» o solicitar agregado al backend.

**Decisiones pendientes.** El titular debe validar la apariencia de las composiciones. Fondo inicial, retiros y conteo físico requieren modelo y trazabilidad antes de introducir «Efectivo esperado» o diferencias de arqueo. Filtrar por medio requiere cobertura completa o soporte de API. Ignorar filas vacías en servidor es un cambio funcional independiente. Unificar la procedencia de fechas con el organizador requiere contrato de datos; hasta entonces usar «Fecha por definir» cuando no se conozca. El detalle histórico completo y paginado permanece en el tablero de POS.

**Entrega y límites de evidencia.** Los PNG documentan una propuesta con datos simulados y aritmética comprobada en la fuente. No constituyen evidencia de que el backend haya registrado los movimientos ni de que se haya implementado un arqueo. Revisar la app real y ejecutar las pruebas de cada fase al integrar la implementación.
