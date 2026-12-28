# HANDOFF — MORE PRICE

Este documento permite que Codex, Claude u otro agente continúe sin reconstruir la conversación
anterior. Cada agente lo actualiza al terminar una unidad de trabajo, dentro del mismo pull request.

## Tuki · Privacidad por cajero · 28/12/2026

**Publicado y verificado en producción sobre `3d303c1`**. Se validó la interfaz antes de promover el despliegue de Vercel. [Tuki](https://tuki-uy.vercel.app/app) entrega el menú restringido, Mi caja, Mis ventas y el bloqueo de informes sin caché. Las rutas de eventos, espacio de trabajo, catálogo e historial rechazaron consultas sin sesión con 401, incluso al indicar otro rol en la URL. El inicio sin credenciales devolvió 400. Se verificó el acceso del servicio al evento y al titular mediante lectura en la base de producción. No había cajeros activos. La verificación con dos cajeros se hizo en QA sin crear cuentas ni transacciones en producción. Sin despliegue adicional de Preview. Próxima comprobación operativa sugerida, observar la primera apertura con fondo contado cuando el titular dé de alta al equipo real.

Por indicación de Juan, el rol Cajero de Tuki en producción queda limitado a Punto de venta, Mis ventas y Mi caja. Reemplaza la política anterior de lectura compartida. Administración y Solo lectura mantienen la consulta general. El acceso temporal de demostración de Preview trabaja sobre su entorno de simulación.

- `backend/catalog-http.ts` deriva el permiso de la sesión y del rol vigente del evento en la misma transacción de lectura. El cajero recibe 403 al consultar directamente `catalog` o `ledger`. Su `workspace` usa consultas independientes en `backend/cashier-workspace.ts`. Incluye productos y disponibilidad para vender, sus tickets brutos y el detalle de su turno. Se excluyen costos, directorios, compras, informes, stock histórico, totales generales, reintegros de terceros y operaciones de otros usuarios. No se expone el saldo anterior. La pantalla de una caja ocupada solo informa disponibilidad.
- Para abrir se ingresa el monto contado y el origen del fondo. Para el cajero, una revisión opaca ligada a la cuenta, usuario, versión y última apertura o cierre sustituye los identificadores del turno anterior y la versión del libro general. El servidor bloquea la cuenta y controla membresía, turno, datos vigentes y reintentos. El historial contable persiste sin redacciones para Administración. Las secuencias del cajero son relativas al inicio de su turno. Al cerrar puede descargar su PDF mientras su cierre sea el más reciente de la caja. La apertura siguiente retira el comprobante de esa vista. Se conserva el ticket de cada venta propia.
- La interfaz restringe también los enlaces directos y las exportaciones. Si se ingresa o sale en otra pestaña del mismo navegador se descarta la vista anterior. Después de publicar, recargar las pestañas que conserven una versión anterior. Los permisos se aplican en las rutas de servidor aunque haya una página antigua abierta.
- Sin migración ni nuevos permisos de base de datos. Las pruebas de escritura se ejecutan exclusivamente en PostgreSQL local de QA. Continuidad en `codex/tuki-prelanzamiento` sobre `53a2952` sin integrar en `main`.

**Verificado local**. TypeScript y 30 casos aprobados en tandas. Las pruebas de lectura de archivos y de importación en navegador se repitieron por separado tras exceder el tiempo de espera. En la prueba local de importación se configuró Edge sin aceleración gráfica y con hasta 60 segundos para esperar los controles. Se mantuvieron los tiempos de lectura de archivos y las validaciones de producción. La prueba de API de equipo se ejecutó también con el rol restringido. Se comprobaron dos cajeros homónimos, consultas directas y filtros alterados, ausencia de saldos y movimientos ajenos, reintentos y revisión vencida después de un turno sin movimientos. En Edge a 390 px se probaron dos sesiones, apertura con fondo contado, venta desde Ver pedido, PDF del ticket y del cierre, segunda caja sin acceso al turno, suspensión y restauración. La devolución de QA se hizo desde el turno administrativo y se comprobaron los saldos y existencias finales.

## Tuki · Equipo y responsables de las operaciones · 28/12/2026

**Publicado y verificado en producción sobre `ddeaec0`**. Se preparó el despliegue sin mover el dominio, se validaron el HTML y el módulo de Usuarios, y se promovió a [Tuki](https://tuki-uy.vercel.app/app). Respondieron el login, la interfaz y sus recursos sin caché. El servidor rechazó el acceso al equipo sin sesión, la activación vacía, el origen ajeno y el alta anterior. El acceso de prueba sigue cerrado. Se comprobó en lectura el evento, la cuenta titular activada y el permiso de estado con el rol restringido. Los navegadores pedían iniciar sesión. No se ingresaron credenciales ni se crearon invitaciones, cuentas u operaciones en producción.

**Verificado local**. Pasaron los 30 casos en tandas, 28 pruebas de regresión y las 2 de equipo. La de API usó también el rol restringido. Se verificó por separado la activación móvil del titular. En la ampliación de la prueba móvil del equipo se ajustó una espera para comprobar que el diálogo de reactivación queda oculto al cerrarlo. Se repitió con éxito la secuencia de invitación, cambio de sesión en otra pestaña, suspensión, restablecimiento, rol de lectura y filtro de actividad. El cambio posterior a la compilación se limita a esa prueba y este registro.

Solicitud de Juan en esta rama `codex/tuki-prelanzamiento`. Cada cajero debe ingresar con su cuenta y la operación debe conservar su autor. Publicación en el proyecto existente de Vercel con dominio [Tuki](https://tuki-uy.vercel.app/app), sin integrar a `main`.

- En **Usuarios → Invitar persona** el titular elige nombre, correo y rol. Comparte en privado el enlace generado. No se envían correos. Caduca a las 24 horas, se consume una sola vez y se reemplaza al generar otro. La persona elige su clave de al menos 15 caracteres. El fragmento desaparece de la barra de direcciones. El servidor guarda solo la huella del enlace en la auditoría y excluye la huella de las respuestas del panel.
- Cajero puede cobrar y abrir, arquear y cerrar su turno. Administración del evento agrega ingresos y retiros manuales, compras, pagos, proveedores, devoluciones y stock. Solo lectura no registra operaciones. Los tres roles pueden consultar y exportar la información del evento. Los roles no ocultan los importes ni los informes de otros turnos. Solo el titular gestiona el equipo, incluido el historial de invitación, activación, rol y suspensión. Las rutas de alta anteriores quedan cerradas en producción.
- Un cambio de rol o suspensión revoca sesiones, conserva la historia y exige cerrar antes el turno afectado. Para cuentas pendientes, un cambio de rol o suspensión invalida la invitación. Restaurar el acceso no revive enlaces ni sesiones. Una caja admite un turno abierto. La sesión determina quién opera. Si cambia la cuenta en otra pestaña, se rechaza la acción de la vista anterior.
- **Movimientos → Responsable** filtra por UUID. La ficha de cada integrante enlaza a sus operaciones. La interfaz muestra el nombre y la terminación del identificador para distinguir homónimos. Excel incluye el ID completo en las hojas de operaciones. Los tickets, reintegros y cierres de producción identifican a la persona. Las ventas y sus movimientos de stock y dinero se atribuyen al usuario de la sesión y los reversos al responsable de la corrección.
- Las tablas existentes de PostgreSQL 18 admiten el flujo. Se ajustó `backend/production-grants.sql`. En la base dedicada se aplicó `GRANT UPDATE(status) ON more_price.users TO tuki_web` para suspender y restablecer. Se verificó con el rol real que no puede editar el correo, eliminar usuarios ni cambiar auditorías. No se reescriben datos históricos ni se reinicializan usuarios, stock o caja.

**Verificado local**. TypeScript y pruebas con PostgreSQL de QA. `tests/verify-team-api.mjs --restricted` ejecuta la API con los permisos de producción en un rol local efímero. Comprueba dos activaciones simultáneas, enlaces invalidados, cuentas homónimas en turnos consecutivos, rechazo de operaciones ajenas, ventas con identificador manipulado, stock, caja y reintegros compensatorios, trazabilidad, cambios de rol y revocación. `tests/verify-team-ui.mjs` usa Edge a 390 px con dos sesiones separadas. Ambos se incluyen en `node tests/verify-tuki.mjs`, con la variante restringida disponible por separado. La opción restringida requiere un clúster de pruebas que permita crear el rol local.

**Alcance**. Las pruebas que crean usuarios y operaciones se ejecutan exclusivamente en QA. Sin despliegue separado en Preview. La próxima mejora sugerida es recuperar la clave de una cuenta ya activada después de comprobar la identidad. El titular hoy puede suspender una cuenta, sin conocer ni reemplazar la clave del cajero.

## Tuki · Acceso de producción · 27/12/2026

**Verificado en producción sobre `dd79bbc`**. El dominio público abre el login de Tuki en una sesión limpia de Edge a 390 px sin acceso de demostración. El enlace anterior devuelve 307, conserva la consulta y permite llegar al formulario de activación con el fragmento original. Se verificó el control de origen de la API, el rechazo de contraseña vacía y la desactivación del acceso de Preview. Esta comprobación no estableció una contraseña ni consumió la activación del titular.

El dominio de producción asignado y verificado al proyecto es [tuki-uy.vercel.app](https://tuki-uy.vercel.app/app). El proyecto técnico de Vercel sigue siendo `more-price` en `armhel-ferreteria`. El origen permitido por la API en producción debe ser exactamente `https://tuki-uy.vercel.app`. Se conserva el control de origen y la exclusión de entradas de prueba. El dominio anterior se redirige al nuevo con código 307, preservando ruta y parámetros. Las cookies son exclusivas de cada dominio. El usuario inicia sesión con su misma cuenta al ingresar al nuevo sitio. La base y las credenciales se conservan.

## Tuki · Primera publicación con datos propios · 27/12/2026

Por solicitud expresa de Juan se publicó Tuki en producción con usuario `admin`, contraseña elegida por el titular y negocio vacío. Las instrucciones anteriores que limitaban el despliegue a Preview corresponden a etapas históricas. La publicación se hizo desde `codex/tuki-prelanzamiento`, sin integrar en `main`.

**Verificado en producción**. El 27/12 se promovió la compilación de `f6f774b` en Vercel, después de comprobar la entrada en el despliegue preparado. El enlace estable es [Tuki](https://more-price.vercel.app/app). En una sesión limpia de Edge a 390 px se comprobaron el login sin cuenta Vercel, la activación de usuario y la eliminación del fragmento de la barra de direcciones. El servidor rechazó una clave vacía, la combinación predeterminada y el ingreso de prueba. No se completó el acceso privado del titular ni se simularon ventas en producción. Para futuras publicaciones verificar que el despliegue elegido contenga estos cambios. El dominio aún conserva el nombre del proyecto original.

**Configuración aplicada**. Recurso Neon `tuki-production` independiente de `more-price-preview`. En PostgreSQL 18 se aplicaron el esquema v0.1 y las migraciones hasta v0.7. El servicio usa una conexión directa de rol restringido `tuki_web` con permisos de `backend/production-grants.sql`. En producción la aplicación exige `TUKI_RUNTIME_DATABASE_URL`. No usa el rol propietario de la integración. Se crearon un administrador, el evento activo Tuki, una caja sin fondo y la opción de proveedor Sin especificar. Se comprobó en lectura que había cero productos, inventario, operaciones y credenciales. No se ejecutaron semillas de prueba. El código interno del evento conserva la compatibilidad con los módulos de caja, compras y devoluciones.

**Acceso**. Variables de producción `MORE_PRICE_ORIGIN`, `TUKI_SHIFT_EVENT`, `TUKI_ADMIN_ID`, `TUKI_SETUP_DIGEST` y `TUKI_RUNTIME_DATABASE_URL`. El enlace de activación solo sirve para crear la primera credencial dentro de los siete días desde el alta. La clave la elige el titular en Tuki. No almacenar aquí el enlace ni las credenciales. El código de un solo uso se transmite por fragmento y se elimina de la URL al abrir. La credencial y la auditoría se registran en una sola sentencia. No existe contraseña predeterminada. Si el enlace vence antes de usarlo, revisar el estado antes de coordinar una nueva activación. Conservar los dos entornos aislados y no sembrar datos en producción.

**Verificado local**. TypeScript y pruebas de activación local con claves efímeras en PostgreSQL de QA. `node tests/verify-production-login.mjs` comprueba concurrencia, reutilización, contraseña corta, alias, acceso al evento, rechazo del operador de Preview y salida. Con `--mobile` se comprobó el formulario móvil, confirmación de contraseña e ingreso automático en Edge. La cuenta de producción quedó reservada para el titular.

## Tuki · Devoluciones y anulaciones · 26/12/2026

Por pedido de Juan, Codex retomó el desarrollo sobre `6a57ab1` en `codex/tuki-prelanzamiento`. El traspaso del 18 de diciembre queda como antecedente. No hay que volver a implementar los reintegros. Consultar el registro del 26 de diciembre al final del documento para conocer las pruebas y los límites.

En el panel conectado, abrir **Ventas**, buscar el ticket por número, producto o cliente y elegir **Devolver o anular**. Se requiere un turno abierto en la caja del cobro. Para revisar un reintegro confirmado, usar **Reintegros del período** o **Ver detalle** en la venta original. El acceso compartido de prueba permanece limitado a Preview y usa datos simulados persistentes.

## Archivo · Transferencia a Claude del 18/12/2026

**Estado histórico al 18/12/2026, hora de Uruguay.** El proyecto More Price ahora se llama Tuki. El repositorio conserva su nombre. El plan que sigue fue la base del trabajo del 26 de diciembre.

**Próxima tarea solicitada por Juan**

> Continuá con las devoluciones y anulaciones de ventas, totales y parciales, que se actualicen el stock y la caja sin modificar los turnos cerrados. Agregá el comprobante en PDF, verificá todo y pasame el enlace para probarlo.

**Pendiente al momento de la transferencia.** Ver el resultado del trabajo de Codex del 26 de diciembre al final del registro.

### Punto de partida en GitHub

1. Abrí la rama [`codex/tuki-prelanzamiento`](https://github.com/etcheverryjuan59-cloud/MorePrice/tree/codex/tuki-prelanzamiento). Leé `CLAUDE.md`, `AGENTS.md` y los documentos que indican. La punta antes de este traspaso era `fe6d58a`, con código de Caja en `9d828ab`. `main` estaba en `35e3a4a` y carece de esta cadena de cambios. La rama de Tuki estaba limpia y sincronizada.
2. Creá una rama propia, por ejemplo `claude/tuki-devoluciones`, desde la punta de la rama de Tuki que incluye este documento. Con Git local y el árbol limpio se puede usar `git fetch origin --tags`, `git switch -c claude/tuki-devoluciones origin/codex/tuki-prelanzamiento` y `git merge-base --is-ancestor 9d828ab HEAD`. En GitHub seleccioná explícitamente la rama de origen al crear la nueva.
3. Reservá acá los archivos que vayas a tocar. Publicá los commits con las pruebas y actualizá este registro. Indicá la dependencia de la rama Tuki al abrir la revisión. Juan revisa antes de integrar en `main`. Mantener producción intacta.

### Qué está disponible

| Cambio | Código y evidencia | Estado |
|---|---|---|
| Importaciones, exportaciones, POS con IVA, pedido móvil editable, ticket térmico de 80 mm | `5280f2d`, `1fac66f`, `35c35bf` | Verificado local y pruebas en Preview según el registro inferior |
| Bebidas, proveedores, clientes y reposición con datos de prueba | `e40c90a`, `b3ea8b2` | La barra usa datos simulados y operaciones persistentes |
| Compras y altas de productos conectadas al inventario y al efectivo | `e25c4ad`, `310bb59` | Verificado local y en Preview |
| Compras a crédito, cuenta corriente, pagos parciales y transferencias | `058b6be`, `f72d316` | Verificado local y en Preview |
| Turnos, ingresos, retiros, arqueo, diferencias, historial, Excel y cierre A4 | `9d828ab`, `fe6d58a` | Verificado local y en Preview. Ver cifras y límites en la sección «18/12/2026 · Caja por turno en Tuki» |

**Última foto de prueba**, sujeta a cambios. Preview protegido `more-price-g81k2f87p-armhel-ferreteria.vercel.app`, ruta `/app?prueba=1&bebidas=1&vista=caja`. Turno cerrado, UYU 2.743, diferencia cero, Coca-Cola 600 ml 55 unidades, Sprite 600 ml 18 y deuda previa de UYU 100. Consultá el estado actual antes de probar. Usá ventas nuevas identificables. Preservá la deuda y los cierres anteriores. El enlace privado se entregó en el chat y vence el 25/12/2026 a las 23:28 de Uruguay. El dominio por sí solo está protegido por Vercel. Nunca guardar el enlace con su clave en Git.

### Recorrido técnico para las devoluciones

**Revisado estáticamente.** Estas son recomendaciones de implementación para la tarea pendiente.

- Trabajá sobre el panel conectado de `/app`, evento de prueba `TUKI-BEBIDAS-V1`. La demo en memoria sirve como referencia visual. Preservá el acceso simple de prelanzamiento, el tema por usuario, la vista horizontal y el pedido inferior en móvil vertical. El operador compartido de Preview limita la identificación individual.
- **Entrada y permisos.** Seguí `backend/auth-http.ts`, `sales-http.ts`, `cash-sale.ts` y `cash-shifts.ts`. Propuesta de ruta `POST /events/:eventId/sales/:saleId/refunds` con clave de idempotencia, tipo de corrección, motivo obligatorio, cuenta, turno vigente e ítems. Validá actor, evento activo, pertenencia, rol y turno en servidor. Respetá los límites actuales del operador de prueba y denegá al lector.
- **Historial inmutable.** Registrá una operación compensatoria nueva vinculada a la venta. En `database/more_price_schema_v0.1.sql` existe `operations.reverses_operation_id` con referencia del mismo evento. Apunta al ID de la operación, distinto de `sales.id`. Conservar la venta, el pago y los movimientos originales permite reconstruir el cierre anterior. Diferenciá anulación y devolución, total y parcial. Mostrá el estado acumulado y cuánto queda por devolver. Si se necesita ampliar el esquema, documentar la propuesta y seguir las reglas de migración del repo.
- **Cantidades y dinero.** `backend/workspace.ts` expone `items[].id` como ID de producto. Si necesitás el ID de línea, agregá `sale_items.id` en otro campo. Usá el precio y total históricos. En `cash-sale.ts` las cantidades tienen tres decimales y los importes cuatro. Calculá por acumulado y asigná el residuo al último reintegro para que la suma nunca supere la línea. Validá duplicados y cantidades ya corregidas, incluso si se combinan ambos tipos. Para una anulación, revertí el stock de la cantidad anulada. Para mercadería devuelta en mal estado, proponé un destino explícito y trazable que evite reincorporarla al stock vendible.
- **Atomicidad.** Recuperá reintentos idénticos sin volver a afectar saldos. Revisá `lockCashRequest`, `assertCashShift` y el patrón de `backend/purchases.ts`. Serializá las correcciones de una misma venta, bloqueá los productos en orden estable y después la cuenta. Validá el turno abierto del cajero tras el bloqueo de caja, aunque la venta sea de otro turno ya cerrado. Sin turno o efectivo suficiente, rechazar toda la operación. Grabar stock, salida de efectivo, versiones, auditoría y comprobante recuperable en la misma transacción. No reabrir ni recalcular el turno de origen.
- **Consultas y pantalla.** Revisá `backend/catalog-http.ts`, `backend/workspace.ts`, `public/app.js`, `public/views.js` y `public/tuki/{reports,shift-ledger,cash-shifts,shift-pdf}.js`. Desde Ventas y el detalle, permitir elegir productos, cantidades y motivo, revisar impacto antes de confirmar y recuperar una respuesta perdida. Mostrar ventas brutas, reintegros y neto sin restar dos veces. Separar reintegros de retiros manuales en el turno actual. Los cierres usan la secuencia contable por cuenta. Conservar esa delimitación.
- **Comprobante.** Reutilizá `public/tuki/ticket.js` y el jsPDF local para un PDF de 80 mm descargable y reimprimible con referencia a la venta y a la corrección, fecha de Uruguay, operador, tipo, motivo, líneas, total reintegrado y destino del stock. Conservar el ticket original y la indicación de comprobante demostrativo sin valor fiscal.

### Verificación y entrega esperadas

**Punto de control anterior.** TypeScript y 24 de 24 pruebas pasaron en el equipo local para la versión de turnos. La transferencia solo modifica documentación. El clúster de QA quedó detenido después de las pruebas. Los resultados anteriores no certifican las devoluciones.

1. Usá Node 24, PostgreSQL 18 y Edge con Playwright. En el equipo de Juan existe un entorno de QA aislado en `%LOCALAPPDATA%\more-price-qa`, con `use-qa.ps1`. Verificá primero que el clúster local de pruebas esté activo. `tests/verify-tuki.mjs` exige `127.0.0.1:55439`, base `more_price_test`, sin variables de Vercel. El repo incluye migraciones hasta v0.7. El arranque histórico hasta v0.4 por sí solo no reproduce el entorno actual.
2. Ejecutá desde la raíz `node node_modules/typescript/bin/tsc -p backend/tsconfig.json --noEmit` y `node tests/verify-tuki.mjs`. Agregá las nuevas pruebas al ejecutor. Tomá como modelos `tests/verify-shift-api.mjs`, `tests/verify-shift-ui.mjs` y `tests/verify-shift-pdf.mjs`. Revisá las limitaciones declaradas en `database/verificacion_conciliacion.sql` respecto a reversos.
3. Caso mínimo propuesto para QA aislada con precio de UYU 110 y stock 10. Abrir A con UYU 1.000, vender tres unidades y cerrar A en UYU 1.330 con stock 7. Guardar el detalle del cierre. Abrir B con UYU 1.330, devolver una unidad apta y comprobar UYU 1.220 y stock 8. Corregir las dos restantes y verificar UYU 1.000 y stock 10. Releer el cierre A y su PDF, comparar importes y movimientos originales. Probar también ambos tipos totales y parciales por separado, reimpresión y Excel sin mutaciones.
4. Cubrí reintegro excesivo, doble toque, reintento tras corte, claves distintas concurrentes, carrera con cierre, otra cuenta o evento, permisos, caja cerrada o insuficiente, redondeo y cambio de precio. Verificá móvil a 320 y 390 px, horizontal y ambos temas. Si Claude carece del entorno, entregar pruebas reproducibles y marcar qué quedó **pendiente de verificación local**.
5. Tras verificar, desplegá solo a Preview del proyecto `more-price` del equipo `armhel-ferreteria`. Las variables `TUKI_PREVIEW_TRIAL_EVENT` y `TUKI_SHIFT_EVENT` deben apuntar al mismo evento de bebidas. Evitá versiones anteriores sin control de turno. Verificá que la nueva URL privada funcione desde una sesión limpia sin cuenta de Vercel. La ruta directa ya probada es Caja. Si se agrega un acceso directo a Ventas, revisá el selector inicial en `public/app.js`. Entregá a Juan en privado el enlace, vencimiento, ejemplo de PDF y resultados. No subir credenciales, enlaces privados ni archivos de entorno.

**Después de esta tarea**, Juan recibió como propuestas permisos por usuario, rentabilidad, mermas e inventario, cuentas de clientes, indicadores y comparación de eventos. La prioridad confirmada son las devoluciones y anulaciones.

## Estado de referencia

| Dato | Valor |
|---|---|
| Repositorio | https://github.com/etcheverryjuan59-cloud/MorePrice (público por decisión del titular, 28/11/2026) |
| Rama estable | `main` |
| Último commit de `main` al crear este documento | `c272902` (27/11/2026) |
| Etiquetas de referencia | `v0.1.0-local-verificada`, `v0.1.1-local-verificada` |
| Estado funcional | Ver [PROJECT_STATE.md](../PROJECT_STATE.md) |
| Diseño | PoolXParty aprobado y congelado (ver [AGENTS.md](../AGENTS.md)) |

## Quién trabaja y con qué recursos

| Agente | Entorno | Puede ejecutar pruebas | Limitaciones |
|---|---|---|---|
| Codex | Computadora de Juan (Node 24, PostgreSQL 18.7, Edge) | Sí, contra PostgreSQL local y navegador | Sujeto a su límite de uso |
| Claude | Chat de claude.ai con GitHub conectado | No contra PostgreSQL 18 de Juan; el entorno de Claude no tiene la base ni Node 24 | Todo lo que no se ejecutó se marca como no probado |

Lo que Claude cambia sin ejecutarlo queda como **pendiente de verificación local** hasta que Codex o
Juan lo prueben y lo registren acá.

## Etiquetas de verificación

Usar siempre estas etiquetas al describir un cambio, en commits, pull requests y en esta tabla:

- **Verificado local**: ejecutado contra PostgreSQL y/o navegador, con resultado registrado.
- **Revisado estáticamente**: leído y razonado, sin ejecutar.
- **Sin probar**: escrito, sin revisión ni ejecución.

## Registro de sesiones

| Fecha (UTC) | Agente | Rama | Resumen | Verificación |
|---|---|---|---|---|
| 2026-12-28 | Codex | `codex/tuki-prelanzamiento` | Acceso del cajero limitado a sus tickets, POS y caja propia | 30 casos locales en tandas. Verificado acceso y configuración en producción sobre `3d303c1` |
| 2026-12-28 | Codex | `codex/tuki-prelanzamiento` | Equipo, roles, turnos por cajero y responsables por operación | 30 casos locales aprobados. Verificado acceso y configuración de producción sobre `ddeaec0` |
| 2026-12-27 | Codex | `codex/tuki-prelanzamiento` | Dominio tuki-uy.vercel.app, origen de producción y redirección anterior | Verificado en producción sobre `dd79bbc` |
| 2026-12-27 | Codex | `codex/tuki-prelanzamiento` | Lanzamiento de Tuki en producción con base independiente, activación inicial y alta de proveedores | Verificado local y acceso público en producción sobre `f6f774b` |
| 2026-12-26 | Codex | `codex/tuki-prelanzamiento` | Devoluciones y anulaciones, reimpresión, conciliación y totales netos | Verificado local, 27 pruebas aprobadas tras corregir y repetir la nueva prueba móvil |
| 2026-12-19 | Codex | `codex/tuki-prelanzamiento` | Transferencia a Claude sobre `fe6d58a`. Caja terminada, devoluciones y anulaciones pendientes | Revisado estáticamente. Documentación |
| 2026-12-17 | Codex | `codex/tuki-prelanzamiento` | Reportes, importación, IVA, móvil, demo y recuperación de operaciones | Verificado local, 13 de 13 pruebas en serie |
| 2026-11-27 | Codex | `main` | Consolidación en GitHub, directriz de continuidad, versiones `v0.1.x` | Verificado local (según PROJECT_STATE.md) |
| 2026-11-28 | Claude | `claude/coordinacion-codex` | Protocolo de coordinación, HANDOFF.md y CLAUDE.md. Solo documentación | Revisado estáticamente |

## Ramas y trabajo en curso

Codex · Privacidad del cajero sobre `53a2952` en `codex/tuki-prelanzamiento` por instrucción de Juan. El registro de pruebas y publicación está al inicio.

Anotar acá cada rama abierta y los archivos que está tocando, para evitar ediciones simultáneas
incompatibles.

| Rama | Agente | Archivos en edición | Estado |
|---|---|---|---|
| `codex/tuki-prelanzamiento` | Codex | Sin edición activa | Correcciones de ventas en el panel conectado. Pendiente de revisión de Juan antes de integrar. |
| `claude/coordinacion-codex` | Claude | `docs/HANDOFF.md`, `AGENTS.md`, `CLAUDE.md` | Pull request abierto |

## Cómo iniciar el proyecto

Según [README.md](../README.md):

- Demo local en Windows: `Abrir-MORE-PRICE.cmd`, o `.\demo-local.ps1 -SegundoPlano` para iniciar sin abrir el navegador.
- Otro entorno: Node 24 y PostgreSQL 18; `npm ci` en la raíz; aplicar `database/more_price_schema_v0.1.sql` y luego las migraciones v0.2, v0.3 y v0.4 con `psql -v ON_ERROR_STOP=1 -f archivo.sql`; `npm start` para ejecutar.
- Datos de aceptación: `npm run seed:acceptance` (requiere las variables de fixtures indicadas abajo).

## Variables de entorno (nombres, sin valores)

`DATABASE_URL`, `MORE_PRICE_ORIGIN`, `PORT`, `MORE_PRICE_TEST_FIXTURES`,
`MORE_PRICE_FIXTURE_DATABASE`, `MORE_PRICE_ADMIN_PASSWORD`, `MORE_PRICE_OP_PASSWORD`,
`MORE_PRICE_LECTOR_PASSWORD`. Los valores reales nunca van al repositorio.

## Pendiente y próxima tarea

Según PROJECT_STATE.md y ROADMAP.md:

1. Aceptación en Preview contra Neon completada por Codex el 28/11; pendiente acceso desde datos móviles.
2. HTTPS estable para usuarios externos, automatización GitHub/Vercel y acceso QR.
3. Inventario avanzado, movimientos y exportaciones, medios de pago y cierres (ver ROADMAP.md).

Próxima tarea propuesta para Claude: auditoría estática del backend (permisos por evento,
idempotencia, rollback, sesiones) en la rama `claude/auditoria-backend`, con hallazgos separados
de las correcciones para que cada una pueda aceptarse o descartarse por separado.

## Decisiones pendientes del titular

- Visibilidad del repositorio: público por ahora. Se revisará antes de publicar datos reales.
- La clave web de Firebase en `public/firebase-client.json` es pública por diseño; falta confirmar reglas de Firestore y restricciones de dominio o App Check.

## Reserva de trabajo de Codex — 2026-11-28

Rama codex/verificacion-preview, basada en claude/coordinacion-codex (51cd70e),
dependiente del PR #1. Archivos previstos: tests/verify-interface.mjs,
PROJECT_STATE.md, docs/HANDOFF.md y evidencia de aceptación Preview.
Objetivo: probar ventas y reposiciones con respuesta perdida contra Neon.
Estado inicial: Sin probar en Preview. El PR #1 sigue pendiente de aprobación.

## Resultado de Codex — 2026-11-28

Verificado local: Edge ejecutado en el equipo contra Vercel Preview y Neon PostgreSQL 18.7.
La prueba pasó con tres sesiones, venta UYU 200 y reposición 3,25; stock 10 → 8 → 11,25.
Las dos respuestas se interrumpieron tras confirmar y se recuperaron sin duplicación.
Se verificaron actualización del panel y permisos del lector.
Evidencia reproducible del resultado en docs/evidencia/preview-20261128.json.

Archivos modificados: tests/verify-interface.mjs, PROJECT_STATE.md, docs/HANDOFF.md
y docs/evidencia/preview-20261128.json. El verificador conserva el token OIDC en memoria,
limitado al origen HTTPS, incluso al interceptar ventas y reposiciones.
Corrección necesaria: route.fetch omitía la cabecera de protección; route.fallback permite
que los reintentos atraviesen la ruta autenticada del contexto.

Rama codex/verificacion-preview publicada, dependiente de claude/coordinacion-codex.
El PR se dirige a esa rama para mostrar únicamente esta unidad; integrar el PR #1 primero
y luego cambiar la base del PR de Codex a main.
Próximo paso: acceso estable para un dispositivo externo y verificación mediante datos móviles.
La prueba usa credenciales temporales en un evento ficticio nuevo; conserva evidencia
fuera del repositorio en more-price-qa. La base remota contiene los eventos sintéticos
de los intentos; su historial se conserva.

Para repetir, preparar un evento nuevo con backend/seed-acceptance.mjs y las variables
de fixtures. Ejecutar tests/verify-interface.mjs con MORE_PRICE_ORIGIN apuntando a Preview,
MORE_PRICE_QA_FIXTURE, MORE_PRICE_QA_DIR, MORE_PRICE_CHROMIUM y las contraseñas de los
tres usuarios. La CLI vercel env run -e preview proporciona DATABASE_URL y acceso OIDC.
Nunca imprimir esos valores ni guardarlos en Git.

## Reserva Codex — 2026-11-29

Rama codex/validacion-auditoria-20261129 integra las ramas de PR #2 y #4 para verificar.
Archivos previstos: docs/HANDOFF.md, docs/VALIDACION_20261129.md y, si corresponde,
migración v0.5 y verificador de restricciones. Autorización del titular para aprobar
pendientes recibida el 29/11. Primero conciliación solo lectura y cuatro verificadores
originales en PostgreSQL 18. Diseño del limitador global documentado antes de implementarlo.

## Cierre de validación — 2026-11-29

Verificado local: cuatro verificadores originales sin ajustes en PostgreSQL 18.7;
conciliación solo lectura local y Neon sin inconsistencias. Migración v0.5 probada
y aplicada en el clúster local aislado tras respaldo. Neon conserva v0.4.
Verificado local: Edge contra Preview con timeouts activos. Se corrigió incompatibilidad
de parámetros de inicio con el pooler Neon prefiriendo DATABASE_URL_UNPOOLED.
Informe y diseño de limitador en docs/VALIDACION_20261129.md; evidencia de tiempos
en docs/evidencia/preview-timeouts-20261129.json.
Claude: correcciones originalmente verificadas en PG16, repetidas ahora en PG18.
Codex: cambios preparados para integración mediante PR con autorización del titular.
Pendientes: ejecución remota v0.5, implementación y prueba del limitador propuesto,
medición de múltiples eventos/carga y confirmación del teléfono en datos móviles.

## Reserva Codex — 2026-12-02

Rama codex/importacion-validacion, basada en claude/importacion-inventario (4a96c19).
Archivos previstos: backend/import-engine.ts, backend/verify-import-engine.mjs,
docs/HANDOFF.md. Unidad: revisar y probar cantidades, huella canónica y mapeo de columnas.
La importación completa de XLS/XLSX/PDF continúa pendiente de adaptadores, API y UI.

## Transferencia a Claude — 2026-12-02

Rama codex/importacion-validacion basada en claude/importacion-inventario (4a96c19).
Verificado local: node --experimental-transform-types backend/verify-import-engine.mjs
y compilación TypeScript estricta. Son pruebas del núcleo puro; no hay aún importación
de documentos de extremo a extremo.

Cambios: rechazo de separadores regionales mal agrupados y espacios interiores;
huella canónica para 5 y 5,000; precios informativos con cuatro decimales;
mapImportTable valida columnas obligatorias, únicas y existentes, tipos de celda,
ancho de filas y conserva números de fila y códigos textuales con ceros iniciales.
Las pruebas originales de Claude pasan junto con las regresiones añadidas.
Un solo separador sigue interpretándose como decimal: 1.234 significa 1,234 unidades.
Debe explicitarse en la vista previa y permitir corrección antes de confirmar.

Próxima unidad para Claude: adaptadores de archivos XLS/XLSX y PDF a una tabla de
celdas. Evaluar bibliotecas mantenidas y licencias antes de agregarlas. Mantener
separados extracción, mapeo y clasificación. Definir límites de bytes, hojas, páginas,
filas y tiempo. Rechazar fórmulas sin un valor de lectura confiable y nunca ejecutarlas.
Conservar código mostrado (ceros iniciales); no adivinar encabezados duplicados.
PDF escaneado necesita OCR y revisión explícita; una extracción vacía debe mostrar
el problema. No presentar estos formatos como admitidos antes de probar archivos reales.

Después: API con sesión y rol ADMIN, catálogo de SKU normalizado sin colisiones,
preview sin escrituras y confirmación con revalidación del catálogo y permisos.
No confiar en productId, resumen o huella enviados por el cliente. La huella del motor
es de contenido y no sustituye una clave idempotente por evento, usuario y lote.
La primera versión solo suma stock de productos existentes mediante reposiciones
trazables. Descripciones, precios, nuevos productos y filas observadas requieren
resolución explícita. Diseñar atomicidad y recuperación del lote antes de escribir
varias filas; reusar la lógica transaccional existente sin llamadas HTTP internas.
Probar duplicados, cambios entre preview/confirmación, fallo intermedio y concurrencia.

Integración visual pendiente: botón Importar en inventario, selector móvil/PC,
mapeo, vista previa, confirmación y resumen. Conservar diseño y autenticación.
El documento del usuario menciona WordPress, pero MORE PRICE usa Node/TypeScript
y PostgreSQL. Se continúa sobre esa arquitectura.
El usuario confirmó acceso móvil con Wi-Fi y credenciales correctas; datos móviles
todavía no confirmado. No se avanzó en otros módulos.

## Reserva Codex — continuación 2026-12-02
Rama codex/importacion-archivos sobre codex/importacion-validacion.
Archivos previstos: lectores y rutas import-* en backend, public/import.js,
public/app.js, public/views.js, backend/auth-http.ts, backend/start.mjs,
backend/http-json.ts, package.json/lock, verificadores y este HANDOFF.
Objetivo: documentos, mapeo y vista previa autenticada antes de confirmar movimientos.

## Resultado Codex — lectores e interfaz — 2026-12-02

Rama codex/importacion-archivos sobre codex/importacion-validacion (PR #7).
Verificado local: tests/verify-import-files.mjs, tests/verify-import-ui.mjs,
backend/verify-import-engine.mjs y TypeScript estricto.
Prueba móvil 390 px: XLSX con un producto válido y otro inexistente, previsualización,
confirmación, respuesta perdida tras escritura, recarga y recuperación. Stock
10 → 12,500 con un único STOCK_RECEIPT. Roles sin ADMIN devuelven 403, sin sesión 401.

Nuevo botón Importar archivo para ADMIN en inventario. Lectura XLS/XLSX con SheetJS
0.20.3 oficial, PDF con texto mediante PDF.js 6.5.438. Dependencias fijadas en raíz,
npm install/ci desde raíz. Licencias Apache-2.0.
Límites actuales: 2 MB, 10 hojas, 20 páginas PDF, 1000 filas y 40 columnas por tabla;
worker con 128 MB y plazo de 10 segundos. Dos lecturas concurrentes por instancia.
XLSX con fórmulas o errores se rechaza; XLS/XLSX conserva valores mostrados.
PDF vacío/escaneado indica necesidad de OCR. Extracción PDF basada en posiciones,
sujeta a revisión de columnas y encabezados. No se ejecuta código de documentos.

API POST /events/:event/inventory/imports/extract y /preview exige sesión,
origen y ADMIN en evento abierto. Preview lee catálogo en snapshot, detecta SKU
ambiguos y usa el motor común. Confirmación usa la ruta de reposición existente:
cada fila se reautoriza y confirma individualmente. Un fallo puede dejar un lote
parcial; la UI conserva claves y comprobantes en sessionStorage por usuario/evento.
La recuperación requiere la misma pestaña; cerrar la pestaña pierde ese estado.
El resumen diferencia confirmados, observados y rechazados. Solo se suman filas
importables existentes. Los productos nuevos requieren resolución externa.

Próxima unidad: validar empaquetado y ejecución del worker en Vercel Preview
(vercel.json incluye el worker), probar archivos reales aportados por Juan con
distintas estructuras de PDF y hojas, completar OCR si se requiere y resolver
encabezados fuera de la primera fila. No está verificado en Preview.
Evaluar registro de lotes persistente para recuperar en otro dispositivo y poder
reanudar lotes cuyo producto fue desactivado, antes de habilitar uso operativo.
Los límites son decisiones técnicas reversibles de esta primera implementación.

Archivos: backend/import-document.ts, import-worker.mjs, import-http.ts,
auth-http.ts, http-json.ts, start.mjs; public/import.js, app.js, views.js;
package.json/lock, vercel.json y pruebas de archivos/interfaz.
No se aplicaron migraciones en esta unidad.

## Cambio de prioridad solicitado por Juan

Se solicita revisar el último avance de Claude y continuar el punto de venta.
Importación Excel XLSX verificada en Preview more-price-n0zbymkj8-armhel-ferreteria.vercel.app:
stock 12,500, un movimiento, recuperación tras pérdida de respuesta y permisos correctos.
Al ampliar la prueba, XLS pasa y PDF falla en Preview por falta de
node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs en el bundle.
Corrección pendiente: incluir ese recurso en vercel.json y volver a probar.
PDF sí pasa localmente. tests/verify-import-ui.mjs ahora permite modo Preview con
MORE_PRICE_IMPORT_PREVIEW=1 y OIDC limitado al origen. El test extendido queda
pendiente de pasar íntegro en Preview hasta corregir ese empaquetado.
Se conserva el avance en PR #8 antes de cambiar de módulo por pedido explícito.

## Reserva Codex — punto de venta e IVA
Rama codex/punto-venta-iva sobre Claude 7bf909a, preservando 90e302f.
Juan prioriza precios e IVA. Archivos: public/app.js, public/pos-totals.js, backend/catalog-http.ts, backend/start.mjs, tests/verify-pos-*.mjs, documentación y comentario v0.6. Sin alterar el cobro: precio incluye IVA según decisión reciente. Desglose informativo, no factura fiscal. Verificación aislada PostgreSQL 18 antes de publicar.

## Resultado Codex — precios e IVA en punto de venta

**Verificado local** en PostgreSQL 18.7, Node 24 y Edge: última rama de Claude
`claude/productos-precios` (7bf909a). Pasaron verify-products-prices,
verify-catalog-write, verify-stock-adjustment y verify-event-queries sin modificar
sus pruebas. TypeScript estricto correcto.

Rama `codex/punto-venta-iva`, dependiente de PR #13. Se preservó también 90e302f
con el pendiente PDF de PR #8. No se integró main ni se desplegó Preview.
La migración v0.6 se aplicó únicamente en more_price_test, puerto 55439, tras
pg_dump en formato custom fuera del repositorio y lectura de su índice.
Se corrigió solo el comentario contradictorio de v0.6: la decisión más reciente
registrada en MODELOS_IMPORTACION.md dice que el precio INCLUYE IVA.

El catálogo devuelve taxRate; el pedido usa precios por evento y separa neto e IVA
0/10/22 informativamente. Aritmética entera a cuatro decimales, redondeo del neto
por línea a cuatro decimales; IVA es la diferencia con el bruto. No agrega IVA al
cobro. No es factura fiscal ni persistencia histórica de tasas: eso sigue pendiente.
No se recalcula un comprobante confirmado con tasas actuales.
Ante 409 el pedido recarga precios/stock y exige otro clic antes de cobrar.

Pruebas nuevas: tests/verify-pos-totals.mjs y tests/verify-pos-ui.mjs.
Pedido mixto 122+110+50 = 282, neto 250, IVA 32. Cambio de precio mediante API a
244: primer cobro 409 sin venta; segundo cobro 404,0000 con una sola venta.
Evento de prueba: 01a23639-2843-75c0-8ed1-8086ae5f154a. Capturas inspeccionadas
390 px y 1672 px; sin desborde horizontal móvil. Se conservó estilo PoolXParty.

Próximo paso: revisar e integrar la cadena de PR antes de Preview. La API de
catálogo ahora requiere v0.6; NO desplegarla contra una base anterior.
Pendientes detectados en revisión estática de Claude: vercel.json no reescribe
/catalog/* y local-web-grants.sql no concede los permisos necesarios para las
nuevas escrituras de catálogo/precios (las pruebas de Claude usan el rol QA).
Revisar permisos mínimos y probar esos endpoints con el rol restringido antes
de presentarlos como disponibles en la demo. Persisten también PDF en Preview,
limitador global de login y acceso desde datos móviles pendientes.

## Reserva Codex — permisos y Preview
Continuación autorizada por Juan. Archivos: backend/prepare-local-web.ps1, nuevo SQL de permisos v0.6, verificadores de catálogo/precios, vercel.json, pruebas Preview y este HANDOFF. Se mantiene rama PR #14. Aplicar permisos mínimos al rol restringido y verificar antes de Preview; preservar respaldos y no promover producción.

## Verificación permisos y esquema Preview — 2026-12-02
Verificado local: verify-products-prices y verify-catalog-write usando HTTP con mp_demo_web y fixtures con mp_qa. verify-runtime-permissions confirma sin superusuario/CREATEDB/CREATEROLE y rechaza DELETE de productos/movimientos y UPDATE de auditoría/detalles de venta. Se agrega SQL de permisos por columna, reutilizable por prepare-local-web; TypeScript pasa.
Preview Neon (PostgreSQL 18.7, neondb): respaldo custom fuera de Git con índice leído, v0.5 y v0.6 aplicadas, conciliación devuelve cero filas. Producción sin cambios. vercel.json agrega /catalog y el worker PDF faltante. Despliegue y pruebas remotas pendientes a continuación. El usuario de Neon sigue siendo neondb_owner, no confundir con el rol restringido local.

## Cierre Codex — Preview verificada

**Verificado local**: permisos mínimos con mp_demo_web y pruebas negativas de
borrado/modificación de historial; TypeScript. Verificadores de Claude admiten
MORE_PRICE_HTTP_DATABASE_URL (solo localhost/misma base de pruebas) para separar
el usuario que crea fixtures del que atiende HTTP.

**Verificado en Preview** (evidencia remota, adicional a las etiquetas locales):
https://more-price-d1f5gi3p7-armhel-ferreteria.vercel.app/app
Despliegue dpl_68uAXu9qc8PERGkrdHjGzYYiDiLD, código 6830b3d, entorno Preview,
proyecto more-price del equipo armhel-ferreteria. Protección Vercel conservada;
pruebas autenticadas con OIDC limitado al origen, sin exponer credenciales.
- tests/verify-pos-ui.mjs: pedido mixto con IVA incluido; precio modificado por
  API; rechazo del cobro obsoleto y una sola venta de 404.0000. POST /catalog/products
  devuelve 200. Evento ficticio 01a23686-2e1a-7817-985b-5797bcf22eeb.
- tests/verify-import-ui.mjs: XLS y PDF con texto extraídos; flujo XLSX completo,
  respuesta perdida y recuperación sin duplicar. Stock 12.500 y un movimiento;
  roles sin autorización 403, sin sesión 401. Evento ficticio
  01a23688-2b2f-7205-8ac9-5a1906bfde9e.
- PDF: se resolvió el worker faltante del bundle. La primera prueba de texto con
  columnas muy juntas devolvió código y cantidad en una sola celda. No se cambió
  el lector para adivinar separadores: la prueba positiva usa 40 px entre columnas
  y el diagnóstico conserva las celdas recibidas. Los PDF compactos siguen
  requiriendo revisión del mapeo; esto NO certifica PDFs arbitrarios ni OCR.

Tests remotos: MORE_PRICE_POS_PREVIEW=1 o MORE_PRICE_IMPORT_PREVIEW=1, MORE_PRICE_ORIGIN,
MORE_PRICE_FIXTURE_DATABASE y credenciales inyectadas fuera de Git. El verificador
POS crea su fixture; el de importación requiere MORE_PRICE_QA_FIXTURE y contraseña
ADMIN. Los eventos son sintéticos y se conservan para trazabilidad.

Producción y main no modificados. PR #14 continúa pendiente de integración sobre
PR #13. Siguiente unidad: decidir/instrumentar un rol de ejecución restringido
para Neon (actualmente neondb_owner), mejorar lectura de PDFs compactos y completar
prueba desde datos móviles. El IVA mostrado sigue siendo informativo, no fiscal.

## Tuki · Prelanzamiento

Rama codex/tuki-prelanzamiento sobre main. Cambios en public, entrada de archivos estáticos local y acceso al prototipo. Se conserva el flujo autenticado de eventos.

Verificado local a 1536 × 864 en Edge mediante Playwright. Acceso de demostración desde /app con un clic, navegación por nueve módulos en ambos temas, figura CSS de cinco cubos, carrito con IVA del 22 %, stock y archivos individuales XLSX, PDF y RTF. Se comprobó navegación móvil a 390 px y TypeScript sin errores. El prototipo conserva datos en memoria. La ruta de cuenta conserva autenticación y operaciones PostgreSQL. El diseño completo de la demo todavía no se ha conectado al conjunto de operaciones reales. La migración v0.7 de apariencia queda sin ejecutar. No se verificó sincronización entre dispositivos.

## Tuki · Operaciones de prelanzamiento

Verificado local el 13 de diciembre con PostgreSQL 18, more_price_test en 55439 y servidor mp_demo_web. Aplicada la migración v0.7 con permiso de actualización de apariencia. Dos sesiones de Edge recuperaron el tema de la misma cuenta. Una venta de UYU 200,2002 en un evento exclusivo de prueba dejó una venta confirmada, stock de 10 a 8 y saldo de 0 a 200,2002. Se verificaron las pantallas de ventas, productos, caja y detalle de la operación, sin errores JavaScript.

Abrir-Tuki.cmd inicia el POS en 18877 con un operador local de prueba y la autenticación habitual. Windows DPAPI protege la credencial fuera de Git. La demo estática sigue accesible desde el formulario. El Dashboard conserva el análisis por productos y medios de pago. Sin migración ni despliegue remoto.

## Preview móvil de Tuki

Despliegue Preview verificado en more-price-ojnl2qdrr-armhel-ferreteria.vercel.app. Migración v0.7 aplicada al endpoint Neon de Preview después de comprobar el respaldo. La entrada /app?prueba=1 usa la protección del despliegue y permite iniciar una sesión operativa del evento de prueba móvil. Requiere VERCEL_ENV=preview y TUKI_PREVIEW_TRIAL_EVENT específico del despliegue. Se verificaron las restricciones de rol y evento en el código.

Verificado con navegador nuevo emulado a 390 × 844 mediante enlace privado de Vercel. Una venta en efectivo por UYU 100 dejó el agua mineral en 29 unidades (antes 30) y el saldo en UYU 100 (antes 0). Venta, movimiento de stock y movimiento de caja corresponden a la operación 01a26d85-bbfc-74f6-b575-428bf221498b. La API guardó y devolvió el tema oscuro y se restauró el claro. Sin prueba en teléfono físico. Sin cambios en producción.

## Ajuste móvil vertical · 13 de diciembre

Preview more-price-4xse4a3h4-armhel-ferreteria.vercel.app. En las pantallas de la demo mostradas en las capturas, los indicadores se compactan y las filas de proveedores y comprobantes se redistribuyen en vertical. Verificado en navegador emulado a 320, 360, 390 y 430 px, con gráfico visible, sin desbordamiento de filas o controles y con apertura del detalle del comprobante. Al girar a 640 × 360 se recuperó la tabla horizontal.

## Panel conectado en vertical y resumen del pedido
Preview more-price-njgc4vew2-armhel-ferreteria.vercel.app. Verificado por navegador emulado en Dashboard, POS, Productos, Ventas y Caja a 320, 390 y 430 px. El total coincidió con el pedido al sumar dos unidades del mismo producto. El contador pasó por 2, 1 y 0; la barra permaneció visible al desplazar el catálogo y Ver pedido abrió el acceso al detalle. Se comprobó la tabla horizontal al girar a 844 × 390. Prueba de carrito sin cobro.

## Pedido móvil en el POS conectado
Preview more-price-576oif1sb-armhel-ferreteria.vercel.app. En vertical, Ver pedido abre un diálogo inferior con el mismo carrito y cobro en efectivo. Verificado en Edge emulado a 360 × 560. Se agregaron dos productos, se aumentó y redujo una cantidad, se eliminó una línea y se confirmó una venta del evento de prueba. Cerrar y Nueva venta devolvieron el catálogo a la posición original de 120 px.

## Controles de cantidad en vertical
Verificado en Preview con emulación táctil a 320, 390 y 430 px. Cada tarjeta permite restar y agregar con botones de 44 px, muestra la cantidad y comparte el carrito con Ver pedido. Se comprobó la edición en el panel, eliminación, retorno al catálogo, límite inferior y giro a horizontal sin registrar ventas.

## 14 de diciembre · Importación, exportación y ticket
Verificado localmente en evento aislado de PostgreSQL 18. XLS y PDF con texto extraídos, XLSX validado y confirmado, recuperación tras perder respuesta en 390 px. Stock de 10 a 12,5 en un único movimiento. Sin sesión 401 y rol de lectura 403. Se separó la carga de bibliotecas del límite de lectura tras dos tiempos agotados. Pruebas de formato, fórmulas, OCR, tamaño y totales aprobadas.
Demo local: navegación por nueve secciones, catálogo simulado sin duplicar SKU y stock inicial cero, compra de cuatro unidades, reportes XLSX de compras y proveedores y exportaciones individuales y generales XLSX, PDF y RTF sin variación de stock.
Preview more-price-muz41icjh-armhel-ferreteria.vercel.app: navegación de operador por seis vistas, detalle de producto, descarga de ticket desde Ventas y comparación de existencias, saldos y número de operaciones. Ticket de 80 × 124 mm en ambos flujos, solo se presenta desglose de IVA si está registrado. Pendientes de verificación exhaustiva los formularios de administración y la impresión en papel.

## 17 de diciembre · Tuki en prelanzamiento

**Verificado local** en PostgreSQL 18 aislado y Edge. El comando `node tests/verify-tuki.mjs` aprobó las 13 pruebas. Se ejecuta desde la raíz del repositorio con el entorno de QA local cargado, base `more_price_test`, host de bucle local y puerto 55439. Crea eventos ficticios independientes. Para repetir un subconjunto se pasan las rutas de prueba como argumentos. Ejecutar en serie evita que varias instancias del navegador compitan por memoria. También pasaron la comprobación de tipos, las consultas por evento y pruebas de autenticación y permisos.

- **Panel conectado.** Productos, Ventas, Caja y Movimientos exportan XLSX a partir de los datos visibles del evento y los filtros de la tabla. Ventas incluye hojas de artículos y cobros. El catálogo ahora devuelve el código de producto para buscar y exportar. Una venta de UYU 100 descontó una unidad de 10. Descargar cuatro Excel y dos tickets PDF conservó el inventario, el historial y el saldo de UYU 100.
- **Importación de stock.** Cambiar archivo, hoja o mapeo invalida la previsualización anterior. Se ignoran respuestas desactualizadas y se conserva la operación en curso al reabrir el diálogo. Los ingresos se confirman por fila. Se recuperó una respuesta perdida sin repetir el ingreso de 2,5 unidades. La cantidad final fue 12,5 con un movimiento. Se probaron XLS, XLSX y PDF de texto. Los PDF escaneados requieren OCR. El reporte de existencias es para consulta, importar cantidades suma unidades.
- **Administración y POS.** Alta, asignación de lectura, bloqueo de escritura 403, tema por cuenta y reposición sin alterar caja. IVA de 0, 10 y 22, rechazo de tipos incorrectos, cambio de precio con respuesta 409 y posterior cobro único de UYU 404. Dos cobros que compiten por existencias insuficientes producen un éxito y un rechazo. Se revisaron menú, cantidades, posición, giro y contraste entre 320 y 1672 px. El formulario de acceso se conserva al finalizar la consulta inicial de sesión.
- **Demo en memoria.** Se corrigieron el precio y la cantidad del pedido al editar stock, la cancelación de catálogo, el egreso de compras en efectivo y los avisos de stock. Los patrocinios se registran sin pago. Los comprobantes emitidos conservan sus importes. Los proveedores y las compras de la demo continúan simulados.

En la demo se abrieron las nueve secciones. Se verificaron los Excel de proveedores y compras, un ingreso de cuatro unidades y las exportaciones individuales y generales XLSX, PDF y RTF. El ticket de ejemplo mostró UYU 2.500 más UYU 550 de IVA y un total de UYU 3.050.

### Propuestas pendientes por orden de prioridad

1. Conservar en el servidor el avance de cada lote de importación para recuperarlo desde otro equipo y advertir sobre archivos repetidos sin impedir reposiciones legítimas.
2. Conectar órdenes de compra y recepción de proveedores al evento, con movimientos de stock y egresos conciliables. Separar la recepción del pago y documentar las devoluciones.
3. Probar el ticket de 80 mm en impresora física y el flujo de caja en un teléfono con red intermitente. Los tickets actuales son demostrativos y carecen de valor fiscal.

Sin migraciones de esquema ni cambios en producción. El acceso de prueba es exclusivo de Preview. Mantener los enlaces privados fuera del repositorio.

### Interrupción de red y lectura en móvil

**Verificado local**. Se adaptó `tests/verify-interface.mjs` al acceso actual, al panel inferior y a las rutas de Tuki. Se incorporó a `tests/verify-tuki.mjs` como decimotercera prueba. Administración habilitó a un operador y un lector. Tras perder la respuesta de una venta ya registrada, la recarga y el reintento recuperaron la misma clave, venta y operación. El organizador vio los UYU 200 sin recargar. Se repitió la interrupción al reponer 3,25 unidades. La secuencia de stock fue 10 → 8 → 11,25 y la caja quedó en UYU 200.

Se amplió la escala horaria del gráfico en vertical y se mejoró la lectura del total, la referencia y las acciones de la venta confirmada. Se verificaron los temas claro y oscuro, el ancho de 320 px y el regreso a la presentación habitual al girar el dispositivo.

**Verificado en Preview** sobre `132969a` y repetido sobre `1fac66f` en `more-price-6vwfc6k8v-armhel-ferreteria.vercel.app`. Acceso de operador en sesión nueva, menú, cantidades, edición y retorno al catálogo, rotación, seis módulos, cuatro libros de Excel y ticket de venta. El gráfico cambia de escala al girar y vuelve al diseño vertical. Se comparó el evento antes y después de las descargas y se conservaron las existencias, los saldos y las operaciones. La venta y la reposición con interrupción de red se hicieron en el entorno local aislado. Producción sin cambios.

### 17 de diciembre de 2026 · Barra de bebidas y ticket de Tuki

Por pedido del usuario se incorporó un catálogo de prueba a `codex/tuki-prelanzamiento` sobre `35c35bf`. Hay 172 presentaciones ilustradas, 8 proveedores y 20 clientes ficticios. De ellas, 87 usan como referencia las nueve marcas de [Coca-Cola Uruguay](https://www.coca-cola.com/uy/es/sitemap). Las variedades, tamaños, costos, precios finales en UYU y existencias son ejemplos para probar el sistema. Las ilustraciones se generan localmente en SVG.

- En `/app?prueba=1&bebidas=1`, **Probar punto de venta** usa el evento separado `TUKI-BEBIDAS-V1`. La venta se confirma en PostgreSQL con sus movimientos de stock y caja. El cliente se valida en ese evento y su referencia se conserva en la misma operación y en el control de reintentos. La preparación aditiva en `backend/seed-tuki-drinks.mjs` no restablece cantidades de una prueba anterior. El operador puede consultar catálogos, elegir cliente, cobrar y descargar reportes.
- **Simular compras sin guardar cambios** abre `/tuki/index.html?bebidas=1#entrar`. Las compras y la reposición afectan solo la demo del navegador. En **Productos** se pueden descargar el catálogo y la planilla de stock, revisar la importación de esa planilla y confirmarla una vez. Recargar reinicia los datos. La importación de archivos propios al inventario conectado sigue reservada a quienes tengan permisos de administración.
- El ticket compartido de 80 mm presenta cantidades, precios unitarios, importes, total, cliente y vendedor cuando están disponibles. Muestra el IVA únicamente si quedó registrado. Es demostrativo, sin valor fiscal. Falta comprobarlo con una impresora física.

**Verificado localmente**. TypeScript y 16 de 16 pruebas aprobadas. Se repitieron las de bebidas y ticket al incluir las planillas. Dos cargas iniciales conservaron cinco ventas y UYU 2.985. Una venta adicional de dos Coca-Cola de 600 ml descontó dos unidades y sumó UYU 220. Reutilizar su clave con otro cliente devolvió 409. La demo pasó de 48 a 51 unidades al comprar tres y a 49 al vender dos. El lector de stock aceptó las diez filas del Excel. La prueba del navegador confirmó que cancelar conserva el inventario, aplicar suma 92 unidades una sola vez sin tocar caja y recargar restablece los datos. PDF con cinco páginas para nombres largos y vistas de 320, 390 y 844 px.

**Base de Preview**. Se creó el evento con los 172 productos, 8 proveedores, 20 clientes y cinco ventas por UYU 2.985. El valor de `TUKI_PREVIEW_TRIAL_EVENT` se configura para ese despliegue. Se conservó el evento anterior. Sin migración adicional ni cambios en producción.

**Verificado en Preview sobre `e40c90a`**. Vercel marcó como listo `more-price-7v6c2vpml-armhel-ferreteria.vercel.app`. Una primera espera del punto de venta venció sin causa confirmada. La entrada directa en una sesión nueva respondió correctamente y a continuación se completó dos veces la prueba integral. Se verificaron el acceso sin cuenta de Vercel, la descarga de ambos Excel, la simulación de reposición y reinicio, el catálogo por proveedor, el cliente en el pedido, la búsqueda, las cantidades, la rotación y el PDF descargado de UYU 990. Se comprobó el segundo acceso directo a la demo desde una sesión nueva. La verificación web conservó las 46 Coca-Cola de 600 ml, el saldo de UYU 2.985 y las operaciones iniciales. Los cobros adicionales se ensayaron en local. El navegador emuló los tamaños móviles. Los enlaces temporales quedan fuera de Git.

### 18 de diciembre de 2026 · Compras e importaciones conectadas

Se continuó sobre `b3ea8b2` en `codex/tuki-prelanzamiento` a pedido del usuario. El acceso `/app?prueba=1&bebidas=1&vista=compras` lleva a Compras. El alcance es el evento de bebidas en PostgreSQL. Puede registrar ingresos el administrador del evento y también el operador cuando Preview está configurado para ese evento. Los permisos de los otros eventos no se amplían.

- En Compras o Proveedores se registra mercadería ya recibida. `POST /events/:evento/purchases` valida el proveedor y las líneas, bloquea el inventario en orden de producto y después la caja. El costo final de cada línea se redondea a centésimos. El efectivo genera un egreso en la misma operación. Si falta saldo, se revierte todo. La transferencia se registra como pago externo sin enviar dinero ni tocar efectivo. El historial se puede consultar y exportar a Excel.
- En Productos se puede importar XLS, XLSX o PDF de texto de hasta 2 MB, hasta 200 filas. Se revisan columnas, altas y stock resultante antes de enviar a `POST /events/:evento/inventory/imports/confirm`. Los códigos existentes conservan su precio. Los nuevos requieren nombre y precio final en UYU, usan 22 % de IVA como en el catálogo ficticio y quedan identificados internamente por evento. La importación no genera pagos. Evitar cargar la misma recepción como compra y como importación.
- Ambos flujos guardan la referencia del intento y el pedido pendiente en el navegador. La base valida la clave de idempotencia y el contenido en una transacción con auditoría. Para una importación nueva con las mismas cantidades hay una advertencia y una confirmación adicional. El alcance actual no incluye cuentas por pagar, órdenes pendientes ni conciliación bancaria.

**Verificado local**. TypeScript y 18 de 18 pruebas aprobadas. Se repitieron lectura de archivos e interfaz de compras. Se comprobó el egreso único aun al perder la respuesta y recargar, reintentos simultáneos, permisos, rechazo de saldo insuficiente, reversión por línea inválida, transferencia, exportación, cancelación, importación mixta de altas y reposición, precio preservado y disponibilidad en el punto de venta. Las pantallas se probaron en Edge con dimensiones móviles. No hay cambios de esquema ni despliegue de producción.

**Verificado en Preview sobre `e25c4ad`** en `more-price-m44zo1r3b-armhel-ferreteria.vercel.app`. Con una sesión nueva se registraron dos compras a Distribuidora del Plata. La compra en efectivo de dos Coca-Cola a UYU 63 pasó el stock de 46 a 48 y la caja de UYU 2.985 a UYU 2.859. La transferencia externa de UYU 63 sumó una Fanta (27 a 28). El Excel agregó tres Coca-Cola (48 a 51) sin modificar su precio e incorporó cinco unidades de Limonada de la casa 355 ml (UYU 125,50), visible en Productos y Punto de venta. Quedaron 173 productos y UYU 2.859 en efectivo. La planilla de ejemplo de 92 unidades se revisó y canceló. Otra sesión comprobó la persistencia, exportación de compras, previsualización y cancelación sin cambios. Acceso temporal compartido únicamente en el chat.

### 18 de diciembre de 2026 · Cuentas corrientes de proveedores

Se continuó sobre `310bb59` por pedido del usuario en `codex/tuki-prelanzamiento`. En el evento de prueba `TUKI-BEBIDAS-V1`, Compras y Proveedores admiten recepción a crédito con vencimiento opcional. Al confirmar la recepción, `POST /events/:evento/purchases` con `payment=CREDIT` registra la entrada de stock y la deuda en una transacción. El efectivo queda igual. El acceso directo de Preview usa `/app?prueba=1&bebidas=1&vista=cuentas`.

En Cuentas corrientes se consultan saldos, vencimientos y movimientos por proveedor. Se admite un pago parcial o total de una compra específica. Si se registra un pago general, se aplica por orden de recepción, empezando por la deuda más antigua del proveedor. El Excel permite revisar el resumen, los movimientos, las deudas abiertas y cada importe aplicado. Las compras de contado siguen su flujo anterior.

`POST /events/:evento/supplier-payments` registra el pago y las aplicaciones a las compras, con el saldo anterior y posterior. El pago en efectivo descuenta de la caja elegida y la transferencia registra un pago externo ya realizado. Ninguno modifica stock. Los saldos se calculan a partir de operaciones confirmadas de PostgreSQL. La misma transacción bloquea al proveedor antes de comprobar disponibilidad, reintentos y egresos. Se mantienen el aislamiento por evento, la restricción del operador a la prueba configurada y los permisos de administración existentes. No hay cambios de esquema ni de producción.

**Verificado local**. TypeScript y 21 de 21 pruebas aprobadas. Se cubrieron permisos, vencimientos, pagos simultáneos sobre una misma compra, saldo insuficiente, asignaciones por antigüedad y a una compra específica, auditoría, Excel y recuperación tras perder la respuesta del servidor. En pantalla de 390 y 320 px se comprobó un crédito de UYU 252 por cuatro Coca-Cola, pago de UYU 100 en efectivo y transferencias por UYU 52 y 100. La deuda llegó a cero y el stock se mantuvo en 70 después de la recepción. También se revisó el tema oscuro.

**Verificado en Preview sobre `058b6be`** en `more-price-qifhn9cx5-armhel-ferreteria.vercel.app`. La recepción a crédito de cuatro Coca-Cola de 600 ml a UYU 63 en Distribuidora del Plata pasó el stock de 51 a 55 y mantuvo la caja en UYU 2.859. El pago de UYU 100 en efectivo redujo la deuda de UYU 252 a UYU 152 y la caja a UYU 2.759. El registro de una transferencia de UYU 52 redujo la deuda a UYU 100. El stock se conservó en 55 al pagar. Se dejó la compra con vencimiento 25/12/2026 y ese remanente para practicar. Otra sesión verificó el enlace, el saldo, el Excel, el detalle y la cancelación de una revisión de pago sin guardar nuevos movimientos. Se usó emulación móvil de Edge. Los enlaces privados no se almacenan en el repositorio.

## 18/12/2026 · Caja por turno en Tuki

Implementado en `codex/tuki-prelanzamiento` desde `f72d316` para el evento de bebidas. En el despliegue de prueba se habilitan `TUKI_SHIFT_EVENT` y `TUKI_PREVIEW_TRIAL_EVENT` para el mismo evento. Se reutilizan las operaciones, los movimientos, los estados y la auditoría existentes. No se modificó el esquema ni producción.

- En Caja se abre un turno por cuenta de efectivo en UYU. El fondo indica todo el dinero presente. Si coincide con el saldo previo no se suma otra vez. Ingresos y retiros requieren motivo y no se permite saldo negativo.
- Para ventas, compras y pagos en efectivo se comprueba el turno del operador dentro de la transacción, después del bloqueo de caja. Las recepciones a crédito afectan al inventario y al saldo del proveedor. La transferencia no afecta al efectivo. El turno corresponde al usuario de Tuki. En la prueba, los dispositivos comparten un operador.
- En Arqueo y cierre se ingresa el total o se cuentan billetes y monedas. Si el importe difiere del esperado, se exige motivo antes de llevar el saldo al importe contado. El cierre es definitivo. El próximo turno puede tomar ese nuevo saldo.
- El informe se reconstruye por secuencia contable y verifica saldos, incluso si el turno atraviesa medianoche o un límite no produjo movimiento. Los PDF A4 incluyen el desglose y espacios para firmas. El historial completo mantiene la descarga en Excel.
- Activación limitada al nuevo Preview. Los despliegues anteriores que usan el mismo evento carecen de este control. Usar exclusivamente la nueva URL para las pruebas. Antes del lanzamiento se debe unificar el control para todos los accesos y separar la identidad de cada cajero.

**Verificado local**. TypeScript y 24 de 24 pruebas aprobadas con `node tests/verify-tuki.mjs`. Se comprobaron permisos, versiones, reintentos, pérdida de la respuesta de apertura, apertura y cierre concurrentes, venta frente a cierre, faltantes, sobrantes, fondo y rechazos por efectivo insuficiente. El recorrido con Edge verificó ingreso, retiro, venta, compra al contado, compra a crédito y pago específico, arqueo, cierre, descarga y recuperación del PDF e historial en Excel. Con caja cerrada se bloqueó el cobro. Se probaron tamaños de 320, 390 y 844 px y ambos temas. El PDF se verificó con y sin movimientos y en un caso de nueve páginas. Sin prueba en impresora ni teléfono físico.

**Verificado en Preview sobre `9d828ab`** en `more-price-g81k2f87p-armhel-ferreteria.vercel.app`. Se abrió con UYU 2.759. Ingreso y retiro de UYU 50, venta de una Coca-Cola de 600 ml por UYU 110, reposición de una unidad al contado por UYU 63 y recepción a crédito de una Sprite de 600 ml por UYU 63. La caja se mantuvo en UYU 2.806 hasta el pago en efectivo de esa compra específica. El saldo anterior de deuda de UYU 100 quedó intacto. Coca-Cola pasó de 55 a 54 y volvió a 55. Sprite pasó de 17 a 18. Arqueo con seis denominaciones y cinco movimientos operativos. Esperado y contado UYU 2.743, diferencia cero. Se dejó cerrado.

Desde una segunda sesión sin cuenta de Vercel se validaron el acceso de prueba, el estado final, el bloqueo de cobro sin turno, el PDF del historial y el Excel. Se inspeccionó visualmente el PDF de la primera sesión. Enlace privado temporal conservado fuera del repositorio. Próxima prueba sugerida en teléfono físico con `Entrar a Caja`, `Abrir turno` y `Arqueo y cierre`. Sin despliegue a producción.

## 26/12/2026 · Correcciones de venta en Tuki

**Implementación.** `POST /events/:eventId/sales/:saleId/refunds` en `backend/refunds.ts`, con autenticación y comprobación de origen en `backend/auth-http.ts`. El evento de bebidas requiere `TUKI_SHIFT_EVENT` y, para el operador de prueba, `TUKI_PREVIEW_TRIAL_EVENT` en Preview. Alcance actual del punto de venta conectado, un único cobro confirmado en efectivo UYU sin descuento y una línea por producto. Sin migración de esquema ni cambios en producción.

- Cada acción crea una operación confirmada `SALE_RETURN` o `SALE_VOID` con vínculo `reverses_operation_id`, motivo, operador y líneas históricas. Se bloquean la venta, las existencias afectadas y la caja del turno abierto. Se verifica el saldo disponible y se registran movimientos y auditoría en la misma transacción. Se conservan la venta original, el cobro y los cierres anteriores.
- El total se calcula por línea a partir del precio original y del acumulado ya corregido. Al agotar la cantidad se devuelve el residuo exacto. Cantidades con tres decimales e importes con cuatro. La clave de idempotencia recupera respuestas perdidas. El contador de correcciones evita confirmar una pantalla desactualizada.
- Las anulaciones reponen las unidades. En las devoluciones se puede desmarcar la reposición por producto si no está apto para la venta. El comprobante documenta ese destino. No existe aún un depósito separado de mercadería dañada.
- `public/tuki/refunds.js` ofrece búsqueda, revisión, recuperación y reimpresión. `refund-pdf.js` genera el comprobante demostrativo de 80 mm. Ventas y el Excel distinguen bruto, reintegros y neto por fecha de operación. El turno muestra el egreso en una línea separada en pantalla y en el PDF A4. El panel conserva las gráficas históricas de ventas brutas. La cantidad vendida del inventario descuenta las unidades corregidas incluso sin reposición.

**Verificado local.** TypeScript sin errores. Las 27 pruebas pasaron en PostgreSQL 18 y Edge. El primer recorrido de la suite pasó 26 de 27. La prueba nueva de interfaz encontró dos botones con el mismo ID de cierre, uno dentro del diálogo oculto y el otro en el historial. Se acotó el selector al historial. Se amplió la cantidad en 320 px, se cambió el motivo a un campo multilínea y se repitió el escenario completo con `node tests/verify-tuki.mjs tests/verify-refund-ui.mjs`, resultado 1 de 1. También se verificaron los permisos, bloqueos concurrentes, descarte sin reposición, reintentos tras pérdida de respuesta y saldo insuficiente. Tres Coca-Cola a UYU 110 pasaron del turno A al historial. En B se reintegró una unidad y se anularon las dos restantes. La caja volvió a UYU 2.116,96, el stock a 88 y el contenido extraído del PDF de A quedó idéntico. Emulación a 320, 390 y 844 px, dos temas, Excel y comprobantes de hasta cuatro páginas. Sin prueba en teléfono ni impresora físicos.

**Verificado en Preview sobre `7b30c7a`** en `more-price-zt8n361lr-armhel-ferreteria.vercel.app`, acceso directo en `/app?prueba=1&bebidas=1&vista=ventas`. Se comprobó el recorrido completo de dos turnos con la misma caja del evento de prueba. Se abrió A con UYU 2.743 y 55 Coca-Cola de 600 ml. Una venta de tres unidades por UYU 330 dejó UYU 3.073 y stock 52. Tras el cierre de A se abrió B y se registró una devolución de una unidad por UYU 110, con saldo UYU 2.963 y stock 53. La anulación del saldo por UYU 220 devolvió la caja a UYU 2.743 y el stock a 55. La venta quedó agotada para nuevas correcciones. B se dejó cerrado. El contenido de la página del PDF de A coincidió antes y después. La prueba no modificó compras ni cuentas de proveedores.

Se validó el enlace privado en una segunda sesión sin cuenta de Vercel, sin grabar movimientos nuevos. Reimpresión y Excel de reintegros verificados. El enlace temporal se comparte solo en el chat. La prueba usa un operador compartido y datos simulados en PostgreSQL. No se desplegó a producción.
