\set ON_ERROR_STOP on
BEGIN;

DO $test$
DECLARE
    run_id text := replace(uuidv7()::text, '-', '');
    actor uuid;
    event uuid;
    product uuid;
    account uuid;
    opening uuid;
    sale_op uuid;
    sale uuid;
    opening_move uuid;
    stock_move uuid;
    cash_move uuid;
    stock_before numeric;
    cash_before numeric;
    hit_constraint text;
    failed_op uuid;
    failed_move uuid;
    other_event uuid;
    other_account uuid;
BEGIN
    IF current_database() <> 'more_price_test' THEN
        RAISE EXCEPTION 'La prueba requiere more_price_test, base actual: %', current_database();
    END IF;

    INSERT INTO more_price.users (email, display_name)
    VALUES (run_id || '@example.invalid', 'Operador de prueba') RETURNING id INTO actor;
    INSERT INTO more_price.events (code, name, status, created_by)
    VALUES (left(run_id, 30), 'Evento de prueba', 'ACTIVE', actor) RETURNING id INTO event;
    INSERT INTO more_price.event_users (event_id, user_id, role)
    VALUES (event, actor, 'OPERATOR');
    INSERT INTO more_price.products (name)
    VALUES ('Bebida de prueba') RETURNING id INTO product;
    INSERT INTO more_price.event_products (event_id, product_id, sale_price)
    VALUES (event, product, 100);
    INSERT INTO more_price.accounts (event_id, name, type)
    VALUES (event, 'Caja de prueba', 'CASH') RETURNING id INTO account;
    INSERT INTO more_price.financial_states (account_id, event_id)
    VALUES (account, event);

    INSERT INTO more_price.operations (event_id, user_id, type, status, idempotency_key, reason)
    VALUES (event, actor, 'OPENING_STOCK', 'CONFIRMED', 'opening', 'Carga inicial ficticia')
    RETURNING id INTO opening;
    INSERT INTO more_price.inventory_movements
        (operation_id, event_id, product_id, user_id, type, quantity_delta,
         quantity_before, quantity_after, sequence, effective_at, reason)
    VALUES (opening, event, product, actor, 'OPENING_STOCK', 10, 0, 10, 1,
            now(), 'Carga inicial ficticia')
    RETURNING id INTO opening_move;
    INSERT INTO more_price.inventory_states (event_id, product_id, quantity, version, last_movement_id)
    VALUES (event, product, 10, 1, opening_move);

    SELECT s.quantity INTO STRICT stock_before
    FROM more_price.inventory_states s
    WHERE s.event_id = event AND s.product_id = product FOR UPDATE;
    SELECT s.balance INTO STRICT cash_before
    FROM more_price.financial_states s
    WHERE s.account_id = account FOR UPDATE;

    INSERT INTO more_price.operations (event_id, user_id, type, idempotency_key, reason)
    VALUES (event, actor, 'SALE', 'sale', 'Venta ficticia de dos bebidas')
    RETURNING id INTO sale_op;
    INSERT INTO more_price.sales (operation_id, event_id, user_id, subtotal, total)
    VALUES (sale_op, event, actor, 200, 200) RETURNING id INTO sale;
    INSERT INTO more_price.sale_items (sale_id, event_id, product_id, quantity, unit_price, line_total)
    VALUES (sale, event, product, 2, 100, 200);

    INSERT INTO more_price.inventory_movements
        (operation_id, event_id, product_id, user_id, type, quantity_delta,
         quantity_before, quantity_after, sequence, previous_movement_id, effective_at, reason)
    VALUES (sale_op, event, product, actor, 'SALE', -2, stock_before, stock_before - 2,
            2, opening_move, now(), 'Salida por venta')
    RETURNING id INTO stock_move;
    UPDATE more_price.inventory_states s
    SET quantity = stock_before - 2, version = 2, last_movement_id = stock_move
    WHERE s.event_id = event AND s.product_id = product;

    INSERT INTO more_price.payments
        (operation_id, sale_id, event_id, account_id, method, amount, status, confirmed_at)
    VALUES (sale_op, sale, event, account, 'CASH', 200, 'CONFIRMED', now());
    INSERT INTO more_price.financial_movements
        (operation_id, event_id, account_id, user_id, type, amount_delta,
         balance_before, balance_after, sequence, effective_at, reason)
    VALUES (sale_op, event, account, actor, 'CASH_RECEIPT', 200, cash_before,
            cash_before + 200, 1, now(), 'Cobro en efectivo')
    RETURNING id INTO cash_move;
    UPDATE more_price.financial_states s
    SET balance = cash_before + 200, version = 1, last_movement_id = cash_move
    WHERE s.account_id = account;
    UPDATE more_price.sales SET status = 'CONFIRMED', confirmed_at = now() WHERE id = sale;
    UPDATE more_price.operations SET status = 'CONFIRMED' WHERE id = sale_op;

    IF NOT EXISTS (
        SELECT 1 FROM more_price.operations o
        JOIN more_price.sales s ON s.operation_id = o.id
        JOIN more_price.sale_items si ON si.sale_id = s.id
        JOIN more_price.payments p ON p.sale_id = s.id AND p.operation_id = o.id
        JOIN more_price.inventory_movements im ON im.operation_id = o.id
        JOIN more_price.inventory_movements prev ON prev.id = im.previous_movement_id
        JOIN more_price.v_inventory_current iv ON iv.last_movement_id = im.id
        JOIN more_price.financial_movements fm ON fm.operation_id = o.id
        JOIN more_price.v_financial_current fv ON fv.last_movement_id = fm.id
        WHERE o.id = sale_op AND o.user_id = actor AND o.event_id = event
          AND o.status = 'CONFIRMED' AND o.reason IS NOT NULL
          AND s.status = 'CONFIRMED' AND s.total = 200
          AND si.product_id = product AND si.quantity = 2 AND si.unit_price = 100
          AND p.status = 'CONFIRMED' AND p.amount = 200 AND p.method = 'CASH'
          AND p.account_id = account AND p.currency = s.currency AND fv.currency = p.currency
          AND im.user_id = actor AND im.product_id = product AND prev.operation_id = opening
          AND prev.quantity_before = 0 AND prev.quantity_after = im.quantity_before
          AND im.quantity_before = 10 AND im.quantity_after = 8 AND iv.quantity = 8
          AND fm.user_id = actor AND fm.account_id = account
          AND fm.balance_before = 0 AND fm.balance_after = 200 AND fv.balance = 200
    ) THEN
        RAISE EXCEPTION 'Fallo en la comprobacion de stock, saldo o trazabilidad';
    END IF;

    -- Reintento: la clave repetida debe chocar con la restriccion esperada.
    BEGIN
        INSERT INTO more_price.operations (event_id, user_id, type, idempotency_key)
        VALUES (event, actor, 'SALE', 'sale');
        RAISE EXCEPTION 'Se acepto una clave de idempotencia duplicada';
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS hit_constraint = CONSTRAINT_NAME;
        IF hit_constraint <> 'uq_operations_event_idempotency' THEN
            RAISE;
        END IF;
    END;

    -- El bloque con EXCEPTION crea una subtransaccion. El fallo revierte
    -- la operacion, el movimiento y la proyeccion escritos antes del error.
    BEGIN
        INSERT INTO more_price.operations (event_id, user_id, type, idempotency_key)
        VALUES (event, actor, 'SALE', 'failed-sale') RETURNING id INTO failed_op;
        INSERT INTO more_price.inventory_movements
            (operation_id, event_id, product_id, user_id, type, quantity_delta,
             quantity_before, quantity_after, sequence, previous_movement_id, effective_at)
        VALUES (failed_op, event, product, actor, 'SALE', -1, 8, 7, 3, stock_move, now())
        RETURNING id INTO failed_move;
        UPDATE more_price.inventory_states s
        SET quantity = 7, version = 3, last_movement_id = failed_move
        WHERE s.event_id = event AND s.product_id = product;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No se actualizo el stock antes del fallo simulado';
        END IF;
        RAISE EXCEPTION USING ERRCODE = 'MP001', MESSAGE = 'Fallo simulado antes de cobrar';
    EXCEPTION WHEN SQLSTATE 'MP001' THEN
        NULL;
    END;

    IF EXISTS (SELECT 1 FROM more_price.operations WHERE id = failed_op)
       OR EXISTS (SELECT 1 FROM more_price.inventory_movements WHERE id = failed_move)
       OR NOT EXISTS (
           SELECT 1 FROM more_price.inventory_states s
           WHERE s.event_id = event AND s.product_id = product
             AND s.quantity = 8 AND s.version = 2 AND s.last_movement_id = stock_move
       ) THEN
        RAISE EXCEPTION 'El fallo intermedio dejo efectos parciales';
    END IF;

    INSERT INTO more_price.events (code, name, status, created_by)
    VALUES (left(run_id, 28) || '-B', 'Segundo evento de prueba', 'ACTIVE', actor)
    RETURNING id INTO other_event;
    INSERT INTO more_price.accounts (event_id, name, type)
    VALUES (other_event, 'Caja del segundo evento', 'CASH') RETURNING id INTO other_account;
    BEGIN
        INSERT INTO more_price.payments
            (operation_id, sale_id, event_id, account_id, method, amount)
        VALUES (sale_op, sale, event, other_account, 'CASH', 200);
        RAISE EXCEPTION 'Se acepto un cobro en una cuenta de otro evento';
    EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS hit_constraint = CONSTRAINT_NAME;
        IF hit_constraint <> 'fk_payments_account_same_event' THEN
            RAISE;
        END IF;
    END;

    RAISE NOTICE 'OK: clave duplicada rechazada, fallo revertido y cobro entre eventos rechazado';

    RAISE NOTICE 'OK: 10 -> 8 unidades, caja 0 -> 200 UYU, operacion %', sale_op;
END;
$test$;

ROLLBACK;
