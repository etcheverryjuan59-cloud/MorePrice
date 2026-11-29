# Estado del proyecto

Actualizado el 28 de noviembre de 2026.

## Continuidad

Repositorio oficial https://github.com/etcheverryjuan59-cloud/MorePrice.
GitHub conserva código, decisiones, versiones y evidencia técnica.
La directriz vigente está en docs/DIRECTRIZ_CONTINUIDAD_20261127.md.
El diseño PoolXParty está aprobado y congelado.

## Implementado y verificado localmente

- Node.js 24, PostgreSQL 18.7, sesiones y permisos por evento.
- Venta en efectivo, idempotencia, concurrencia y rollback.
- Reposición fraccionaria con recuperación tras perder la respuesta y recargar.
- Panel, inventario, caja, movimientos, alta de usuarios y asignación de roles.
- Prueba de navegador en escritorio, tablet y móvil con perfiles separados.
- Rol dedicado para el servidor local y recuperación de un respaldo en otra base.

La evidencia reciente es docs/evidencia/reposicion-local-20261126.json.
README.md describe instalación y ejecución. AGENTS.md contiene las reglas permanentes.

## Despliegue

Vercel Preview dpl_9s9Gp5ZRJ4QcAXdfrmngEHa9GNHP alcanzó READY.
URL https://more-price-dfid75w83-armhel-ferreteria.vercel.app/app.
Las variables de Neon están asignadas a Preview. La prueba de navegador contra Neon pasó el 28 de noviembre.
Evidencia en docs/evidencia/preview-20261128.json. Se verificaron venta, reposición,
recuperación tras pérdida de respuesta, actualización entre sesiones y permisos.
Se utilizó Edge local con acceso OIDC a la Preview protegida. Queda pendiente
el acceso de un dispositivo físico por datos móviles.
La página de preparación publicada en producción tiene un alcance distinto del circuito de pruebas.

## Límites y siguiente trabajo

La siguiente tarea es definir y comprobar el acceso HTTPS estable desde dispositivos externos.
Faltan acceso HTTPS estable para usuarios externos, automatización desde GitHub y QR.
Inventario avanzado, medios electrónicos, cierres, exportaciones y tickets siguen en ROADMAP.md.
La publicación de una rama y una etiqueta acredita el código disponible; la aceptación
en producción requiere verificar sus propios datos, permisos y recorrido.
