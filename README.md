# MORE PRICE

Gestión de eventos y punto de venta en efectivo. PostgreSQL 18 guarda usuarios, sesiones, permisos por evento, precios, existencias, ventas, cobros y movimientos. Una venta confirmada enlaza el cambio de inventario y el ingreso de caja con una sola operación. Vercel sirve los archivos de public y dirige la API a la función Node 24. Firebase Remote Config permite ajustar el umbral de aviso de stock, con un valor inicial de cinco unidades.

## Probar en esta computadora

1. Desde esta carpeta, ejecutá `.\demo-local.ps1` si la aplicación está detenida. Abrí http://127.0.0.1:8795/app.
2. En otra consola ejecutá `.\demo-local.ps1 -Cuenta admin`. El comando muestra el correo de prueba y copia la contraseña al portapapeles de tu sesión Windows.
3. Entrá a **Noche en la Rambla → Usuarios**. Usá los correos que muestran las opciones `-Cuenta op` y `-Cuenta lector` para asignar Operador y Solo lectura respectivamente.
4. En otra sesión de navegador, ingresá como operador. Abrí el punto de venta, tocá **Agua mineral** dos veces y **Cobrar en efectivo**. Guardá la referencia que aparece en el comprobante.
5. En un evento recién cargado, el resumen pasa a UYU 200 vendidos, UYU 200 cobrados y UYU 200 en caja. Abrí el movimiento y verificá stock de 10 a 8 y caja de 0 a 200. La carga inicial se ve desde Inventario. La cuenta de lectura puede consultar esos detalles.

## Otro entorno de prueba

Se requiere Node 24 con Argon2 y PostgreSQL 18. Instalá dependencias con `npm ci` en la raíz. En una base nueva y dedicada ejecutá con `psql -v ON_ERROR_STOP=1 -f archivo.sql` primero el esquema v0.1 y luego las migraciones v0.2, v0.3 y v0.4 de database. Usá una conexión TLS en la nube y un usuario de aplicación sin permisos DDL. Configurá DATABASE_URL y el origen HTTPS exacto en MORE_PRICE_ORIGIN. En Vercel, si se omite este último, la función utiliza el dominio único del deployment.

Para generar un evento independiente, configurá MORE_PRICE_TEST_FIXTURES=1, MORE_PRICE_FIXTURE_DATABASE con el nombre de la base y las variables MORE_PRICE_ADMIN_PASSWORD, MORE_PRICE_OP_PASSWORD y MORE_PRICE_LECTOR_PASSWORD con contraseñas exclusivas de prueba de al menos 15 caracteres. Ejecutá `npm run seed:acceptance`. Devuelve identificadores y correos. Cada ejecución crea un evento y tres usuarios nuevos. Para ejecución local usá `npm start`.

La interfaz vigente y las comparaciones contra el original de PoolXParty están documentadas en [Continuidad visual](docs/diseno/CONTINUIDAD.md).

## Evidencia y alcance

La [prueba de interfaz en Edge](docs/evidencia/interfaz.json) confirmó recuperación del comprobante tras perder la respuesta y recargar, actualización del panel de otro usuario y acceso de solo lectura. La prueba utilizó sesiones separadas para administración, barra y consulta. Se guardaron las capturas del [panel de escritorio](docs/evidencia/panel-escritorio.png), [panel móvil](docs/evidencia/panel-movil.png), [punto de venta de escritorio](docs/evidencia/punto-de-venta-escritorio.png) y [punto de venta móvil](docs/evidencia/punto-de-venta-movil.png).

El inventario de fuentes y las adaptaciones de Armhel están en [el inventario](docs/INVENTARIO.md). El [resultado de la prueba API y PostgreSQL](docs/evidencia/venta-postgresql.json) registra reproducción de la venta, conflicto de clave, concurrencia, rollback, aislamiento por evento y permisos. El verificador es backend/verify-cash-api.mjs y requiere una base local de prueba aislada con el esquema migrado.

El circuito usa efectivo y existencias independientes por evento. Débito, crédito, QR, liquidaciones, inversión, costos, compras, importación y exportación siguen en la memoria de producto. La valoración, el inventario compartido, los reversos y los cierres de caja requieren definición. El saldo actual incluye todos los movimientos de caja. Las ventas y los cobros del período se calculan desde sus registros respectivos. El panel inicial carga el historial del evento en una sola lectura consistente. Queda pendiente paginarlo para eventos de gran volumen.
