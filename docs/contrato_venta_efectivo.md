# Confirmación de venta en efectivo

Propuesta para implementar el primer flujo del backend sobre el esquema v0.1. Alcance del primer caso de aceptación: evento, operador autorizado, productos del evento y un cobro en efectivo en la moneda de la cuenta. La Memoria Maestra v0.5 mantiene el modelo general de uno o más cobros por venta y distingue cobro de liquidación.

## Contrato propuesto

- Entrada. Evento, clave de idempotencia, productos y cantidades, cuenta de caja e importe de efectivo. El actor proviene de la sesión autenticada. Los precios vigentes se obtienen del catálogo del evento y se guardan en los ítems. Las cantidades e importes se calculan con decimales de la precisión del esquema.
- Salida tras confirmar. Identificadores de operación, venta y cobro, total y moneda. Si se incluyen existencias o saldos en la respuesta, deben corresponder a los movimientos de esa operación para que un reintento reproduzca los mismos valores.
- Misma clave y misma solicitud. Devolver la venta ya confirmada sin volver a mover inventario ni caja, aunque hayan cambiado los precios desde la primera confirmación.
- Misma clave y solicitud distinta. Devolver un conflicto. Propuesta pendiente de aprobación: persistir junto a la operación una huella de la solicitud normalizada mediante una migración versionada. La restricción actual asegura unicidad, pero por sí sola no distingue solicitudes diferentes. Incluir actor, evento, productos y cantidades normalizados, cuenta, importe y moneda en la comparación.
- Fallo antes del COMMIT. Revertir toda la transacción. Si el COMMIT se completó y se perdió la respuesta, el cliente puede recuperar la venta reenviando la misma clave.
- El caso inicial usa stock suficiente. La política general de stock negativo, reservas y su respuesta de negocio permanece pendiente.

## Secuencia transaccional

1. Autenticar al actor y comprobar su autorización vigente para operar en el evento, también en reintentos.
2. Abrir la transacción y reservar la clave por evento mediante la restricción única de operations. Si ya existe, leer el resultado confirmado y comparar la solicitud. Con READ COMMITTED, tras un INSERT ON CONFLICT DO NOTHING en competencia, consultar la fila en una sentencia posterior.
3. Validar los productos, precios y cuenta del evento. Comprobar moneda e importe del cobro contra el total calculado. Bloquear las filas de estado de inventario con FOR UPDATE en orden estable por producto, seguido de la fila de estado financiero. La carga inicial debe haber creado los estados que este flujo necesita.
4. Crear venta e ítems, registrar el cobro en efectivo y escribir los movimientos sobre los valores de estado leídos bajo bloqueo. Guardar el antes, después, secuencia y último movimiento. Actualizar los estados de inventario y caja en la misma transacción.
5. Confirmar la venta y la operación. Hacer COMMIT antes de devolver el resultado. Si falla alguna escritura o validación, hacer ROLLBACK.

## Criterios para la primera implementación

- Venta en efectivo con 10 unidades y caja en cero. Vender 2 a UYU 100 y comprobar stock 8, caja UYU 200 y navegación hasta la operación y el actor.
- Reenviar la misma solicitud, incluso desde dos conexiones. Confirmar una sola venta, un solo cobro y un movimiento por recurso. Reutilizar la clave con una cantidad distinta y comprobar el conflicto.
- Provocar un fallo antes del cobro y comprobar que no persistan efectos parciales. Verificar que un actor de consulta y una cuenta de otro evento sean rechazados.
- Enviar dos operaciones distintas sobre el mismo producto y comprobar la continuidad del historial. Verificar además el orden de bloqueo cuando comparten varios productos.

## Evidencia disponible

- PostgreSQL local 18.7. En more_price_test se verificaron 16 tablas y 2 vistas del esquema more_price.
- La ejecución de prueba_integridad_more_price.sql reportó stock 10 → 8, caja UYU 0 → 200 y operación 01a1f15e-0bc3-73a6-8f7c-29fc2fe2cc9a. Confirmó el rechazo de la clave duplicada, la reversión del fallo simulado y el rechazo de un cobro cruzado. Terminó con ROLLBACK.
- El escenario MP-TEST-CONC-01 quedó confirmado con stock 5, versión 3 e historial 10 → 8 → 5. La cadena y el puntero al último movimiento devolvieron verdadero. Una comprobación posterior con pg_blocking_pids mostró a B (6784) bloqueada por A (13284). El ROLLBACK de esa comprobación liberó el bloqueo.
- La evidencia anterior corresponde a scripts SQL. Los criterios de aplicación, incluida la reproducción de una respuesta idempotente, siguen pendientes.
