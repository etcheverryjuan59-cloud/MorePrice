# MORE PRICE

Repositorio oficial https://github.com/etcheverryjuan59-cloud/MorePrice.
Las reglas permanentes están en [AGENTS.md](AGENTS.md), el estado en
[PROJECT_STATE.md](PROJECT_STATE.md) y las prioridades en [ROADMAP.md](ROADMAP.md).

Gestión de eventos y punto de venta en efectivo. PostgreSQL 18 guarda usuarios, sesiones, permisos por evento, precios, existencias, ventas, cobros y movimientos. Una venta confirmada enlaza el cambio de inventario y el ingreso de caja con una sola operación. Vercel sirve los archivos de public y dirige la API a la función Node 24. Firebase Remote Config permite ajustar el umbral de aviso de stock, con un valor inicial de cinco unidades.

## Probar en esta computadora

1. Hacé doble clic en [Abrir-MORE-PRICE.cmd](Abrir-MORE-PRICE.cmd). Inicia la base de pruebas y la aplicación en segundo plano, o reutiliza el servidor activo. Abre [la demo local](http://127.0.0.1:8795/app). Podés cerrar la consola después de abrir la demo.
2. En la ventana del lanzador, elegí **S** para ver el correo de administración y copiar la contraseña de prueba. Si ya tenés abierta la demo, podés hacer lo mismo desde PowerShell con `.\demo-local.ps1 -Cuenta admin`.
3. Entrá a **Noche en la Rambla → Usuarios**. Usá los correos que muestran las opciones `-Cuenta op` y `-Cuenta lector` para asignar Operador y Solo lectura respectivamente.
4. En otra sesión de navegador, ingresá como operador. Abrí el punto de venta, tocá **Agua mineral** dos veces y **Cobrar en efectivo**. Guardá la referencia que aparece en el comprobante.
5. En un evento recién cargado, el resumen pasa a UYU 200 vendidos, UYU 200 cobrados y UYU 200 en caja. Abrí el movimiento y verificá stock de 10 a 8 y caja de 0 a 200. La carga inicial se ve desde Inventario. La cuenta de lectura puede consultar esos detalles.

Desde **Inventario → Ver producto**, la administración puede registrar una reposición con cantidad y motivo. Si se interrumpe la confirmación, volvé a Inventario en la misma pestaña y elegí **Recuperar reposición**. El formulario conserva los datos enviados aunque recargues la página. Al confirmar, muestra las unidades anteriores y posteriores.

En esta computadora, el servidor HTTP escucha en loopback en el puerto 8795 y usa el rol `mp_demo_web` en `more_price_test`, PostgreSQL 18 del puerto 55439. Su contraseña queda protegida con DPAPI para el usuario de Windows en `%LOCALAPPDATA%\more-price-qa`. El aprovisionamiento del rol para este clúster se repite con `.\backend\prepare-local-web.ps1`. El esquema de negocio sigue en las migraciones versionadas de `database`. Para iniciar el servidor sin abrir el navegador, usá `.\demo-local.ps1 -SegundoPlano`.

El [estado del servidor local](http://127.0.0.1:8795/ready) usa la misma conexión que la interfaz para leer la tabla de eventos. Devuelve HTTP 200 cuando la lectura funciona y HTTP 503 cuando falla. Se comprobó el caso 503 con una segunda instancia del servidor apuntada a un puerto local sin base de datos.

## Otro entorno de prueba

Se requiere Node 24 con Argon2 y PostgreSQL 18. Instalá dependencias con `npm ci` en la raíz. En una base nueva y dedicada ejecutá con `psql -v ON_ERROR_STOP=1 -f archivo.sql` primero el esquema v0.1 y luego las migraciones v0.2, v0.3 y v0.4 de database. Usá una conexión TLS en la nube y un usuario de aplicación sin permisos DDL. Configurá DATABASE_URL y el origen HTTPS exacto en MORE_PRICE_ORIGIN. En Vercel, si se omite este último, la función utiliza el dominio único del deployment.

Para generar un evento independiente, configurá MORE_PRICE_TEST_FIXTURES=1, MORE_PRICE_FIXTURE_DATABASE con el nombre de la base y las variables MORE_PRICE_ADMIN_PASSWORD, MORE_PRICE_OP_PASSWORD y MORE_PRICE_LECTOR_PASSWORD con contraseñas exclusivas de prueba de al menos 15 caracteres. Ejecutá `npm run seed:acceptance`. Devuelve identificadores y correos. Cada ejecución crea un evento y tres usuarios nuevos. Para ejecución local usá `npm start`.

La interfaz vigente y las comparaciones contra el original de PoolXParty están documentadas en [Continuidad visual](docs/diseno/CONTINUIDAD.md).

## Evidencia y alcance

La [prueba de interfaz en Edge](docs/evidencia/interfaz.json) confirmó recuperación del comprobante tras perder la respuesta y recargar, actualización del panel de otro usuario y acceso de solo lectura. La prueba utilizó sesiones separadas para administración, barra y consulta. Se guardaron las capturas del [panel de escritorio](docs/evidencia/panel-escritorio.png), [panel móvil](docs/evidencia/panel-movil.png), [punto de venta de escritorio](docs/evidencia/punto-de-venta-escritorio.png) y [punto de venta móvil](docs/evidencia/punto-de-venta-movil.png).

El inventario de fuentes y las adaptaciones de Armhel están en [el inventario](docs/INVENTARIO.md). El [resultado de la prueba API y PostgreSQL](docs/evidencia/venta-postgresql.json) registra reproducción de la venta, conflicto de clave, concurrencia, rollback, aislamiento por evento y permisos. El verificador es backend/verify-cash-api.mjs y requiere una base local de prueba aislada con el esquema migrado.

El 26 de noviembre de 2026 se repitió el circuito en Edge contra la aplicación local con el rol de base de datos dedicado. Se vendieron dos aguas por UYU 200 y se registró una reposición de 3,25 unidades. En ambas operaciones se interrumpió la respuesta después de confirmar en PostgreSQL y se recuperó el comprobante al recargar. La reposición dejó 11,25 unidades, un solo movimiento de ingreso y UYU 200 en caja. Los identificadores de ambas operaciones y las resoluciones verificadas figuran en la [evidencia de esta ejecución](docs/evidencia/reposicion-local-20261126.json).

Antes de sustituir el superusuario de pruebas por la cuenta del servidor, se guardó el respaldo local `%LOCALAPPDATA%\more-price-qa\antes-rol-web-20261126-201620.dump`. Se restauró con PostgreSQL 18.7 en la base independiente `mp_recuperacion_20261126202050` del mismo clúster. Se leyeron allí la venta de UYU 200 y la reposición de la primera ejecución. El servidor sigue atendiendo sobre `more_price_test`. La verificación de estos cambios corresponde al entorno local.

El circuito usa efectivo y existencias independientes por evento. Débito, crédito, QR, liquidaciones, inversión, costos, compras, importación y exportación siguen en la memoria de producto. La valoración, el inventario compartido, los reversos y los cierres de caja requieren definición. El saldo actual incluye todos los movimientos de caja. Las ventas y los cobros del período se calculan desde sus registros respectivos. El panel inicial carga el historial del evento en una sola lectura consistente. Queda pendiente paginarlo para eventos de gran volumen.

## Importación de inventario en desarrollo

La rama de importación agrega **Inventario → Importar archivo** para administración.
Admite XLS, XLSX y PDF con texto, hasta 2 MB. Permite elegir hoja y asociar código,
cantidad, descripción y precio informativo. La primera fila debe contener encabezados
únicos. Las filas observadas o rechazadas se muestran antes de confirmar.

Cada fila importable agrega stock mediante una reposición independiente. Si se pierde
una respuesta, abrí Importar en la misma pestaña para recuperar y continuar. Los ingresos
ya confirmados permanecen registrados. Los PDF escaneados requieren OCR; las fórmulas
Excel deben convertirse previamente en valores.

Pruebas del lector con node --experimental-transform-types tests/verify-import-files.mjs.
Prueba de interfaz con tests/verify-import-ui.mjs, usando un evento nuevo del generador
de aceptación y las variables de fixtures. Este verificador exige PostgreSQL local
more_price_test en puerto 55439. Estado de publicación y límites en docs/HANDOFF.md.
