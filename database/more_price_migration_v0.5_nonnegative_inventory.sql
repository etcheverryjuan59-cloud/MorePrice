BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE more_price.inventory_states
    ADD CONSTRAINT inventory_states_quantity_nonnegative CHECK (quantity >= 0) NOT VALID;
ALTER TABLE more_price.inventory_states
    VALIDATE CONSTRAINT inventory_states_quantity_nonnegative;
COMMIT;
