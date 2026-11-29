# Instrucciones para Codex — MORE PRICE

Leer primero `docs/MEMORIA MAESTRA.md` (v0.5), después `database/more_price_schema_v0.1.sql` y `README.md`.

## Reglas obligatorias
- Distinguir **aprobado como diseño**, **propuesto**, **pendiente** e **implementado y probado**. No presentar SQL aprobado como ya ejecutado.
- Respetar decisiones: PostgreSQL 18, UUID, `accounts` como modelo financiero común, `operations` como nexo, estado actual separado de movimientos históricos.
- Garantizar trazabilidad de causa, usuario, fecha, operación, estado anterior/posterior, idempotencia y atomicidad.
- No modificar ni borrar registros históricos para corregir: emplear nuevas operaciones/reversos.
- No inventar tecnologías para backend/frontend, credenciales, configuraciones, pruebas o funcionalidades ya realizadas.
- Antes de ejecutar SQL o cambiar datos, inspeccionar entorno y solicitar aprobación explícita para cambios potencialmente destructivos. No almacenar contraseñas en archivos del proyecto.
- No modificar los archivos fuente de `docs/` ni el SQL aprobado sin registrar propuesta, motivo y autorización. Crear migraciones nuevas versionadas para cambios aprobados.
- Mantener un registro de decisiones, pruebas realizadas y resultados verificables.

## Primer encargo
1. Inspeccionar estructura y documentación.
2. Verificar si PostgreSQL 18 está instalado y accesible, sin asumirlo. Ruta informada del directorio de datos: `C:\Program Files\PostgreSQL\18\data` (no contiene contraseña ni garantiza instalación funcional).
3. Revisar estáticamente el SQL e informar riesgos y discrepancias antes de ejecutarlo.
4. Proponer un plan para validar esquema en una base de datos de pruebas aislada y escenario completo: evento, usuario, producto, stock, venta, cobro, saldo, trazabilidad.
5. Pedir autorización antes de crear base, aplicar esquema o cambiar configuración.

## Continuidad permanente aprobada el 27 de noviembre de 2026

GitHub es la memoria técnica permanente de MORE PRICE. El repositorio oficial es
https://github.com/etcheverryjuan59-cloud/MorePrice.

Antes de intervenir, leer PROJECT_STATE.md, ROADMAP.md, CHANGELOG.md y
docs/DIRECTRIZ_CONTINUIDAD_20261127.md, además de la memoria y el esquema indicados arriba.
La directriz reciente documenta la evolución aprobada y las fases pendientes.
Registrar cada decisión relevante, su motivo, implementación, pruebas y limitaciones
en el repositorio. La conversación y el estado de un equipo sirven como contexto.

El diseño PoolXParty aprobado queda congelado. Conservar banner, recursos originales,
tipografía, colores, iconos, gráficos, tarjetas y distribución de los tres paneles.
Adaptar las nuevas funciones al diseño existente.

Conservar la arquitectura y la separación por evento. Trabajar en ramas, revisar diferencias
y secretos, probar, actualizar documentación y publicar commits descriptivos.
Preservar respaldos y etiquetas de versiones verificadas. Integrar avances conforme a
los criterios de aceptación documentados. Evitar push forzado y cambios destructivos.

Mantener credenciales, cookies, archivos de entorno reales, datos personales y volcados de
base fuera de Git. Usar .env.example para los nombres y valores ficticios.
El estado público del repositorio requiere revisión del contenido y de los recursos antes
de cada publicación. Documentar por separado verificación local, Preview y producción.

La entrada visual es public/index.html, la interacción está en public/app.js,
las vistas en public/views.js y public/pool.js, el estilo en public/ui.css y public/pool.css.
La API desplegada entra por api/index.ts; el servidor local por backend/start.mjs.
Las transacciones y permisos están en backend; el esquema y migraciones en database.
Las pruebas están en tests y backend/verify-*.mjs.

## Coordinación entre agentes (Codex y Claude) — acordada el 28 de noviembre de 2026

Codex y Claude trabajan sobre este mismo repositorio. Claude tiene GitHub conectado desde el chat
y escribe directamente en él. El repositorio es la única fuente de continuidad: ningún avance
queda solo en una conversación o en un equipo.

1. **Al empezar**: `git fetch --all --tags`, leer `docs/HANDOFF.md`, revisar ramas `claude/*` y `codex/*` y pull requests abiertos. Partir de `main` actualizado o, si el trabajo depende de una rama ajena abierta, de esa rama, anotándolo en HANDOFF.
2. **Ramas**: Codex usa `codex/<tema>` y Claude usa `claude/<tema>`. No se escribe directo en `main`; la integración es por pull request que revisa y aprueba Juan.
3. **Al terminar cada unidad de trabajo**: commit descriptivo, push de la rama y actualización de `docs/HANDOFF.md` (registro de sesiones, ramas en curso, próxima tarea) en el mismo cambio. Un cambio no está terminado hasta que está en el repositorio.
4. **Etiquetas de verificación** obligatorias al describir cambios: *Verificado local*, *Revisado estáticamente* o *Sin probar*. Claude no dispone de PostgreSQL 18 de Juan: lo que Claude cambie en código queda *pendiente de verificación local* hasta que Codex o Juan lo ejecuten y lo registren.
5. **Sin colisiones**: antes de editar, anotar en HANDOFF los archivos que se van a tocar. Si otra rama abierta ya los toca, coordinar por HANDOFF o por pull request.
6. **Seguridad**: el repositorio es público. Nada de secretos, datos personales, datos de operación ni volcados. Sin `push --force`, sin `reset --hard`, sin mover ni borrar las etiquetas `v0.1.x`.
