# Auditoría estática y verificación local del backend — 2026-11-28

Agente: Claude. Rama: `claude/auditoria-backend` (desde `main` c272902).
Alcance: venta en efectivo, reposición, autenticación y sesiones, permisos por evento, administración, consultas y esquema.

## Etiquetas

- **Verificado local**: ejecutado. Entorno: Node 24.22.3 y PostgreSQL 16.15 (Ubuntu). **No es PostgreSQL 18**: el verificador `verify-cash-api.mjs` exige 18, así que se ejecutó una copia temporal con esa aserción relajada. El repositorio no se modificó.
- **Revisado estáticamente**: leído y razonado, sin ejecutar.

## Verificado local

| Prueba | Resultado |
|---|---|
| `verify-cash-api` (permisos, evento ajeno, lector, fallo antes de COMMIT, doble envío con misma clave, clave cambiada, carrera por stock) | Pasó. Stock 10 → 8, caja 200; carrera 5+5 sobre stock 8 → una venta 200 y una 409; estado final 3 unidades y caja 700 |
| `run-auth-test` (login, venta autenticada, reintento, revocación de sesión) | Pasó |
| `run-concurrent-sales` (misma clave en paralelo; claves distintas) | Pasó. Misma clave: 1 venta, 1 cobro, 1 huella. Claves distintas: 2 ventas, stock 5, caja 500 |
| `verify-event-queries` (membresía, ledger, logout) | Pasó |
| Redondeo `cantidad × precio` de la app frente a `round(... ,4)` de PostgreSQL | 20 000 casos aleatorios, 0 diferencias |
| Inmutabilidad de `inventory_movements` (UPDATE) | Rechazado por trigger, como se esperaba |
| Conciliación (`database/verificacion_conciliacion.sql`) sobre datos de prueba | 0 filas |
| Conciliación con alteración controlada (stock +1, caja −50) dentro de transacción revertida | Detectó 4 controles: `STOCK_ESTADO_VS_ULTIMO_MOVIMIENTO`, `STOCK_SUMA_DE_DELTAS`, `CAJA_ESTADO_VS_ULTIMO_MOVIMIENTO`, `CAJA_SUMA_DE_DELTAS`. Tras `ROLLBACK`, 0 filas |

## Revisado estáticamente: hallazgos

1. **Pool de producción sin `lock_timeout` ni `statement_timeout`** (`backend/runtime.mjs`). Solo el script de concurrencia fija `lock_timeout=20s`. Una transacción bloqueada en Neon podría esperar sin límite. Severidad: media. Propuesta: configurar `options` del pool con timeouts acotados.
2. **Limitador de intentos de login en memoria** (`backend/auth-http.ts`). En Vercel, cada instancia serverless tiene su propio mapa, así que el límite de 30 por IP y 5 por correo no es global. Severidad: media en producción. Propuesta: contador en PostgreSQL o servicio externo.
3. **Stock sin restricción `quantity >= 0`** (`inventory_states`). El esquema lo deja pendiente a propósito. La venta sí lo impide en código (`stock insuficiente`), pero una escritura directa o un proceso futuro podría violarlo. Severidad: baja mientras el acceso sea solo por API. Propuesta: decidir la política y agregar `CHECK` en una migración nueva.
4. **`verify-cash-api.mjs` exige PostgreSQL 18** (`assert.match(... /^PostgreSQL 18\./)`). Correcto como política; impide validar en otra versión. Sin cambio propuesto.
5. **Prueba de "stock insuficiente"**: `sell(2,1,...)` del verificador prueba importe incorrecto (409 por total), no falta de stock. La falta de stock queda cubierta solo por la prueba de carrera (5+5 sobre 8). Propuesta: agregar una venta de 9 sobre stock 8 con importe correcto.
6. Los controles de venta consideran solo `CONFIRMED`. La conciliación tiene el mismo límite. Cuando exista reverso, ambos deben extenderse.

No se halló ningún secreto en el historial de `main`, ni `.env`, volcados ni cadenas de conexión reales.

## Uso del script de conciliación

```
psql -v ON_ERROR_STOP=1 -X -f database/verificacion_conciliacion.sql <base>
```

Solo lectura. Sin filas = conciliado. Cada fila indica control, evento, recurso y detalle.

## Próximos pasos sugeridos

1. Codex o Juan ejecutan el script de conciliación en la base de Juan (PostgreSQL 18) y registran el resultado en HANDOFF.
2. Decidir hallazgos 1 y 2 (timeouts y limitador global) antes de ampliar la Preview.
3. Agregar la prueba de stock insuficiente real (hallazgo 5).
