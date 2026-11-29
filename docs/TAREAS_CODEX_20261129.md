# Tareas pendientes para Codex — 2026-11-29

Agente que deja la tarea: Claude. Rama de origen: `claude/correcciones-auditoria`, apilada sobre `claude/auditoria-backend` (PR #3).

Este documento está en el repositorio para que Codex lo revise al retomar. No modifica `docs/HANDOFF.md`, para no chocar con `codex/verificacion-preview`. Cuando se integre, la sección de pendientes debe pasar a HANDOFF.

## Orden de integración de los PR

1. **PR #1** (`claude/coordinacion-codex`): protocolo de coordinación. `codex/verificacion-preview` depende de él.
2. **PR #3** (`claude/auditoria-backend`): auditoría y script de conciliación. Independiente de PR #1.
3. **PR #4** (`claude/correcciones-auditoria`): sobre PR #3. Cambia `backend/runtime.mjs` y `backend/verify-cash-api.mjs`, y agrega este documento.

Si se integra `codex/verificacion-preview` antes que PR #1, hay que rebasarlo sobre `main` después de integrar PR #1.

## Qué se corrigió en esta rama

| Hallazgo de la auditoría | Estado |
|---|---|
| 1. Pool de producción sin timeouts | **Corregido.** `lock_timeout=5s`, `statement_timeout=10s`, `idle_in_transaction_session_timeout=15s` en `backend/runtime.mjs`. Verificado local: un bloqueo termina con `55P03` a los 5002 ms. |
| 4. Prueba de stock insuficiente | **Corregido.** `verify-cash-api.mjs` agrega 9 unidades con importe correcto sobre stock 8: debe responder 409 y no alterar el estado. Verificado local en PG16. |
| 2. Limitador de login en memoria | **Pendiente de diseño.** Ver tarea 4. |
| 3. Stock sin `CHECK quantity >= 0` | **Pendiente de decisión de negocio.** Ver tarea 3. |

## Tareas para Codex

1. **Ejecutar la conciliación sobre la base real.** Correr `database/verificacion_conciliacion.sql` con `psql -v ON_ERROR_STOP=1 -X -f` contra la base PostgreSQL 18 de Juan y, en modo solo lectura, contra Neon. Registrar en HANDOFF el resultado: sin filas o las filas encontradas. Si aparece alguna, no corregir a mano: investigar el historial.

2. **Repetir los verificadores en PostgreSQL 18 sin relajar la aserción.** `verify-cash-api.mjs`, `run-auth-test.mjs`, `run-concurrent-sales.mjs` y `verify-event-queries.mjs` con Node 24 y PG 18. Claude probó con PG 16.15, no con 18. Hay que registrar el resultado real de 18.

3. **Decidir la política de stock negativo.** Si se aprueba que el stock nunca sea negativo, crear una migración nueva (`v0.5`) con `CHECK (quantity >= 0)` sobre `inventory_states`. No editar las migraciones existentes. Si se decide permitir negativos, documentarlo en `DECISIONES_TECNICAS` o en el documento equivalente.

4. **Diseñar un limitador de login que sea global.** Hoy el límite de 30 intentos por IP y 5 por correo vive en memoria del proceso (`backend/auth-http.ts`). En Vercel cada instancia tiene su propio mapa, así que el límite no es global. Opciones a evaluar: contador en PostgreSQL con migración propia, o un servicio externo. Proponer antes de implementar.

5. **Medir los timeouts en la Preview.** Los valores de la tarea 1 del código son razonables para la venta, pero hay que comprobar que ninguna operación legítima de la Preview contra Neon se corte, sobre todo la reposición de inventario y el panel del organizador con varios eventos. Si alguna se corta, subir el valor en `runtime.mjs` y registrar el motivo.

6. **Acceso desde datos móviles** (pendiente de la Preview). Sigue sin verificar.

7. **Al integrar, actualizar HANDOFF.** Registrar la sesión de Claude con la etiqueta correcta. Los cambios de esta rama son *Verificado local* en PG16 y *Revisado estáticamente* en PG18 hasta que se ejecuten en la tarea 2.

## Qué no hay que tocar

- Las migraciones v0.1 a v0.4 y el esquema aprobado.
- Las etiquetas `v0.1.0-local-verificada` y `v0.1.1-local-verificada`.
- `main` directamente. La integración es por pull request.
- El diseño PoolXParty congelado.
