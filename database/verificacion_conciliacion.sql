-- MORE PRICE — Verificación de conciliación (SOLO LECTURA)
-- Devuelve una fila por cada inconsistencia entre estado actual e historial.
-- Sin filas = conciliado. No modifica datos ni crea objetos.
-- Uso: psql -v ON_ERROR_STOP=1 -X -f database/verificacion_conciliacion.sql <base>
-- Límite conocido: los controles de venta consideran solo ventas CONFIRMED; los reversos
-- (REVERSED) se incorporarán cuando exista el circuito de reversos.

WITH
inv_last AS (
  SELECT DISTINCT ON (event_id, product_id) event_id, product_id, id, sequence, quantity_after
  FROM more_price.inventory_movements
  ORDER BY event_id, product_id, sequence DESC
),
inv_sum AS (
  SELECT event_id, product_id, sum(quantity_delta) AS total
  FROM more_price.inventory_movements GROUP BY event_id, product_id
),
inv_chain AS (
  SELECT event_id, product_id, id, sequence, quantity_before, previous_movement_id,
         lag(id) OVER w AS prev_id, lag(quantity_after) OVER w AS prev_after, lag(sequence) OVER w AS prev_seq
  FROM more_price.inventory_movements
  WINDOW w AS (PARTITION BY event_id, product_id ORDER BY sequence)
),
fin_last AS (
  SELECT DISTINCT ON (account_id) event_id, account_id, id, sequence, balance_after
  FROM more_price.financial_movements
  ORDER BY account_id, sequence DESC
),
fin_sum AS (
  SELECT account_id, sum(amount_delta) AS total
  FROM more_price.financial_movements GROUP BY account_id
),
fin_chain AS (
  SELECT event_id, account_id, id, sequence, balance_before, previous_movement_id,
         lag(id) OVER w AS prev_id, lag(balance_after) OVER w AS prev_after, lag(sequence) OVER w AS prev_seq
  FROM more_price.financial_movements
  WINDOW w AS (PARTITION BY account_id ORDER BY sequence)
)
SELECT 'STOCK_SIN_HISTORIAL' AS control, s.event_id, s.product_id AS recurso,
       'cantidad=' || s.quantity || ' versión=' || s.version AS detalle
FROM more_price.inventory_states s
LEFT JOIN inv_last l USING (event_id, product_id)
WHERE l.id IS NULL AND (s.quantity <> 0 OR s.version <> 0)
UNION ALL
SELECT 'STOCK_ESTADO_VS_ULTIMO_MOVIMIENTO', s.event_id, s.product_id,
       'estado=' || s.quantity || '/v' || s.version || ' último=' || l.quantity_after || '/seq' || l.sequence
FROM more_price.inventory_states s JOIN inv_last l USING (event_id, product_id)
WHERE s.quantity <> l.quantity_after OR s.version <> l.sequence OR s.last_movement_id IS DISTINCT FROM l.id
UNION ALL
SELECT 'STOCK_SUMA_DE_DELTAS', s.event_id, s.product_id,
       'estado=' || s.quantity || ' suma_movimientos=' || t.total
FROM more_price.inventory_states s JOIN inv_sum t USING (event_id, product_id)
WHERE s.quantity <> t.total
UNION ALL
SELECT 'STOCK_CADENA_ROTA', event_id, product_id,
       'movimiento=' || id || ' seq=' || sequence
FROM inv_chain
WHERE CASE WHEN prev_id IS NULL
           THEN previous_movement_id IS NOT NULL OR quantity_before <> 0
           ELSE previous_movement_id IS DISTINCT FROM prev_id OR quantity_before <> prev_after OR sequence <> prev_seq + 1
      END
UNION ALL
SELECT 'CAJA_SIN_HISTORIAL', s.event_id, s.account_id,
       'saldo=' || s.balance || ' versión=' || s.version
FROM more_price.financial_states s
LEFT JOIN fin_last l USING (account_id)
WHERE l.id IS NULL AND (s.balance <> 0 OR s.version <> 0)
UNION ALL
SELECT 'CAJA_ESTADO_VS_ULTIMO_MOVIMIENTO', s.event_id, s.account_id,
       'estado=' || s.balance || '/v' || s.version || ' último=' || l.balance_after || '/seq' || l.sequence
FROM more_price.financial_states s JOIN fin_last l USING (account_id)
WHERE s.balance <> l.balance_after OR s.version <> l.sequence OR s.last_movement_id IS DISTINCT FROM l.id
UNION ALL
SELECT 'CAJA_SUMA_DE_DELTAS', s.event_id, s.account_id,
       'estado=' || s.balance || ' suma_movimientos=' || t.total
FROM more_price.financial_states s JOIN fin_sum t USING (account_id)
WHERE s.balance <> t.total
UNION ALL
SELECT 'CAJA_CADENA_ROTA', event_id, account_id,
       'movimiento=' || id || ' seq=' || sequence
FROM fin_chain
WHERE CASE WHEN prev_id IS NULL
           THEN previous_movement_id IS NOT NULL OR balance_before <> 0
           ELSE previous_movement_id IS DISTINCT FROM prev_id OR balance_before <> prev_after OR sequence <> prev_seq + 1
      END
UNION ALL
SELECT 'COBRO_EFECTIVO_SIN_MOVIMIENTO_DE_CAJA', p.event_id, p.id,
       'operación=' || p.operation_id || ' importe=' || p.amount
FROM more_price.payments p
WHERE p.status = 'CONFIRMED' AND p.method = 'CASH'
  AND NOT EXISTS (
    SELECT 1 FROM more_price.financial_movements m
    WHERE m.operation_id = p.operation_id AND m.account_id = p.account_id
      AND m.type = 'CASH_RECEIPT' AND m.amount_delta = p.amount)
UNION ALL
SELECT 'VENTA_TOTAL_VS_COBROS', s.event_id, s.id,
       'total=' || s.total || ' cobrado=' || coalesce(c.paid, 0)
FROM more_price.sales s
LEFT JOIN LATERAL (
  SELECT sum(p.amount) AS paid FROM more_price.payments p
  WHERE p.sale_id = s.id AND p.status = 'CONFIRMED') c ON true
WHERE s.status = 'CONFIRMED' AND s.total <> coalesce(c.paid, 0)
UNION ALL
SELECT 'VENTA_SUBTOTAL_VS_LINEAS', s.event_id, s.id,
       'subtotal=' || s.subtotal || ' líneas=' || coalesce(l.lines, 0)
FROM more_price.sales s
LEFT JOIN LATERAL (
  SELECT sum(i.line_total) AS lines FROM more_price.sale_items i WHERE i.sale_id = s.id) l ON true
WHERE s.status = 'CONFIRMED' AND s.subtotal <> coalesce(l.lines, 0)
ORDER BY 1, 2, 3;
