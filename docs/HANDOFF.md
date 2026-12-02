# HANDOFF — MORE PRICE

Este documento permite que Codex, Claude u otro agente continúe sin reconstruir la conversación
anterior. Cada agente lo actualiza al terminar una unidad de trabajo, dentro del mismo pull request.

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
| 2026-11-27 | Codex | `main` | Consolidación en GitHub, directriz de continuidad, versiones `v0.1.x` | Verificado local (según PROJECT_STATE.md) |
| 2026-11-28 | Claude | `claude/coordinacion-codex` | Protocolo de coordinación, HANDOFF.md y CLAUDE.md. Solo documentación | Revisado estáticamente |

## Ramas y trabajo en curso

Anotar acá cada rama abierta y los archivos que está tocando, para evitar ediciones simultáneas
incompatibles.

| Rama | Agente | Archivos en edición | Estado |
|---|---|---|---|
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
