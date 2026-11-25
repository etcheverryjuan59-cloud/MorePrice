\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $$ BEGIN
    IF current_database() <> 'more_price_test' THEN
        RAISE EXCEPTION 'Base incorrecta: %', current_database();
    END IF;
END $$;
SET LOCAL lock_timeout = '120s';
DO $stock$
DECLARE
    current_stock more_price.inventory_states%ROWTYPE;
    actor_id uuid;
    op_id uuid;
    move_id uuid;
BEGIN
    SELECT s.* INTO STRICT current_stock
    FROM more_price.inventory_states s
    JOIN more_price.events e ON e.id = s.event_id
    JOIN more_price.products p ON p.id = s.product_id
    WHERE e.code = 'MP-TEST-CONC-01' AND p.sku = 'MP-TEST-CONC-01'
    FOR UPDATE OF s;
    IF current_stock.quantity <> 8 OR current_stock.version <> 2 THEN
        RAISE EXCEPTION 'Sesion B: se esperaba stock 8 y version 2, se obtuvo % y %',
            current_stock.quantity, current_stock.version;
    END IF;
    SELECT created_by INTO STRICT actor_id FROM more_price.events WHERE id = current_stock.event_id;
    INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,reason)
    VALUES (current_stock.event_id,actor_id,'STOCK_ADJUSTMENT','CONFIRMED','concurrency-B','Salida ficticia B')
    RETURNING id INTO op_id;
    INSERT INTO more_price.inventory_movements
        (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,
         sequence,previous_movement_id,effective_at)
    VALUES (op_id,current_stock.event_id,current_stock.product_id,actor_id,'STOCK_ADJUSTMENT',
        -3,current_stock.quantity,current_stock.quantity - 3,current_stock.version + 1,
        current_stock.last_movement_id,now())
    RETURNING id INTO move_id;
    UPDATE more_price.inventory_states
    SET quantity = current_stock.quantity - 3, version = current_stock.version + 1, last_movement_id = move_id
    WHERE event_id = current_stock.event_id AND product_id = current_stock.product_id;
    RAISE NOTICE 'Sesion B: stock % -> %, movimiento %',
        current_stock.quantity,current_stock.quantity - 3,move_id;
END;
$stock$;
COMMIT;
SELECT s.quantity AS stock_final, s.version,
       array_agg(m.quantity_after ORDER BY m.sequence) AS historial,
       bool_and(CASE WHEN m.sequence = 1 THEN m.previous_movement_id IS NULL
                     ELSE prev.sequence = m.sequence - 1 AND prev.quantity_after = m.quantity_before
                          AND prev.id IS NOT NULL END) AS cadena_correcta,
       bool_or(m.sequence = s.version AND m.id = s.last_movement_id AND m.quantity_after = s.quantity) AS estado_enlazado
FROM more_price.inventory_states s
JOIN more_price.events e ON e.id = s.event_id
JOIN more_price.products p ON p.id = s.product_id
JOIN more_price.inventory_movements m ON (m.event_id,m.product_id) = (s.event_id,s.product_id)
LEFT JOIN more_price.inventory_movements prev ON prev.id = m.previous_movement_id
WHERE e.code = 'MP-TEST-CONC-01' AND p.sku = 'MP-TEST-CONC-01'
GROUP BY s.quantity,s.version,s.last_movement_id;
