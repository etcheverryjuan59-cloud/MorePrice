\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
    IF current_database() <> 'more_price_test' THEN
        RAISE EXCEPTION 'Base incorrecta: %', current_database();
    END IF;
END $$;
DO $fixture$
DECLARE
    actor_id uuid;
    evt_id uuid;
    prod_id uuid;
    op_id uuid;
    move_id uuid;
BEGIN
    INSERT INTO more_price.users (email, display_name)
    VALUES ('concurrencia-01@example.invalid', 'Operador ficticio de concurrencia') RETURNING id INTO actor_id;
    INSERT INTO more_price.events (code, name, status, created_by)
    VALUES ('MP-TEST-CONC-01', 'Prueba ficticia de concurrencia', 'ACTIVE', actor_id) RETURNING id INTO evt_id;
    INSERT INTO more_price.event_users (event_id,user_id,role) VALUES (evt_id,actor_id,'OPERATOR');
    INSERT INTO more_price.products (sku,name)
    VALUES ('MP-TEST-CONC-01','Producto ficticio de concurrencia') RETURNING id INTO prod_id;
    INSERT INTO more_price.event_products (event_id,product_id) VALUES (evt_id,prod_id);
    INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,reason)
    VALUES (evt_id,actor_id,'OPENING_STOCK','CONFIRMED','opening','Carga inicial ficticia') RETURNING id INTO op_id;
    INSERT INTO more_price.inventory_movements
        (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,sequence,effective_at)
    VALUES (op_id,evt_id,prod_id,actor_id,'OPENING_STOCK',10,0,10,1,now()) RETURNING id INTO move_id;
    INSERT INTO more_price.inventory_states (event_id,product_id,quantity,version,last_movement_id)
    VALUES (evt_id,prod_id,10,1,move_id);
END;
$fixture$;
COMMIT;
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
    IF current_stock.quantity <> 10 OR current_stock.version <> 1 THEN
        RAISE EXCEPTION 'Sesion A: se esperaba stock 10 y version 1, se obtuvo % y %',
            current_stock.quantity, current_stock.version;
    END IF;
    SELECT created_by INTO STRICT actor_id FROM more_price.events WHERE id = current_stock.event_id;
    INSERT INTO more_price.operations (event_id,user_id,type,status,idempotency_key,reason)
    VALUES (current_stock.event_id,actor_id,'STOCK_ADJUSTMENT','CONFIRMED','concurrency-A','Salida ficticia A')
    RETURNING id INTO op_id;
    INSERT INTO more_price.inventory_movements
        (operation_id,event_id,product_id,user_id,type,quantity_delta,quantity_before,quantity_after,
         sequence,previous_movement_id,effective_at)
    VALUES (op_id,current_stock.event_id,current_stock.product_id,actor_id,'STOCK_ADJUSTMENT',
        -2,current_stock.quantity,current_stock.quantity - 2,current_stock.version + 1,
        current_stock.last_movement_id,now())
    RETURNING id INTO move_id;
    UPDATE more_price.inventory_states
    SET quantity = current_stock.quantity - 2, version = current_stock.version + 1, last_movement_id = move_id
    WHERE event_id = current_stock.event_id AND product_id = current_stock.product_id;
    RAISE NOTICE 'Sesion A: stock % -> %, movimiento %',
        current_stock.quantity,current_stock.quantity - 2,move_id;
END;
$stock$;
\echo Sesion A mantiene el bloqueo. Ejecutar ahora el script de B antes de COMMIT.
