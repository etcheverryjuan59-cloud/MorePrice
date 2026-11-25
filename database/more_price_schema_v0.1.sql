-- MORE PRICE — Schema físico PostgreSQL 18
-- Versión de diseño: 0.1
-- Fecha: 2026-11-17
-- Estado: PROPUESTO / EJECUTABLE; pendiente de aprobación y pruebas contra una instancia PostgreSQL 18.
--
-- Decisiones ya aprobadas que implementa:
--   1) PostgreSQL 18 como base principal.
--   2) UUID como claves internas.
--   3) accounts como modelo financiero común.
--   4) OPERACION como nexo común.
--   5) Estado actual separado de historial trazable.
--   6) Correcciones mediante nuevas operaciones/reversos, no edición silenciosa del historial.
--
-- Nota UUID:
-- PostgreSQL 18 incorpora uuidv7() de forma nativa. Se utiliza como DEFAULT para
-- obtener UUID ordenables temporalmente sin depender de extensiones.

BEGIN;

CREATE SCHEMA IF NOT EXISTS more_price;
SET search_path TO more_price, public;

-- ============================================================================
-- FUNCIONES AUXILIARES
-- ============================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Los registros históricos son inmutables. Registre una reversión, compensación o nueva acción trazable.';
END;
$$;

-- ============================================================================
-- IDENTIDAD Y EVENTOS
-- ============================================================================

CREATE TABLE users (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    email           varchar(255) NOT NULL,
    display_name    varchar(150) NOT NULL,
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ck_users_email_not_blank
        CHECK (btrim(email) <> ''),
    CONSTRAINT ck_users_display_name_not_blank
        CHECK (btrim(display_name) <> ''),
    CONSTRAINT ck_users_status
        CHECK (status IN ('ACTIVE', 'BLOCKED', 'DISABLED'))
);

CREATE UNIQUE INDEX uq_users_email_ci
    ON users (lower(email));

CREATE TABLE events (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    code            varchar(30) NOT NULL,
    name            varchar(150) NOT NULL,
    description     text,
    status          varchar(20) NOT NULL DEFAULT 'DRAFT',
    base_currency   char(3) NOT NULL DEFAULT 'UYU',
    starts_at       timestamptz,
    ends_at         timestamptz,
    created_by      uuid NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_events_code UNIQUE (code),
    CONSTRAINT fk_events_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT ck_events_code_not_blank
        CHECK (btrim(code) <> ''),
    CONSTRAINT ck_events_name_not_blank
        CHECK (btrim(name) <> ''),
    CONSTRAINT ck_events_status
        CHECK (status IN ('DRAFT', 'ACTIVE', 'CLOSED', 'CANCELLED')),
    CONSTRAINT ck_events_currency
        CHECK (base_currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_events_dates
        CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);

CREATE TABLE event_users (
    event_id        uuid NOT NULL,
    user_id         uuid NOT NULL,
    role            varchar(20) NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT pk_event_users PRIMARY KEY (event_id, user_id),
    CONSTRAINT fk_event_users_event
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT,
    CONSTRAINT fk_event_users_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT ck_event_users_role
        CHECK (role IN ('ADMIN', 'OPERATOR', 'VIEWER'))
);

-- ============================================================================
-- CATÁLOGO
-- ============================================================================

CREATE TABLE products (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    sku             varchar(100),
    name            varchar(200) NOT NULL,
    description     text,
    unit            varchar(30) NOT NULL DEFAULT 'UNIT',
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_products_sku UNIQUE (sku),
    CONSTRAINT ck_products_name_not_blank
        CHECK (btrim(name) <> ''),
    CONSTRAINT ck_products_unit_not_blank
        CHECK (btrim(unit) <> ''),
    CONSTRAINT ck_products_status
        CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

CREATE TABLE event_products (
    event_id        uuid NOT NULL,
    product_id      uuid NOT NULL,
    sale_price      numeric(18,4) NOT NULL DEFAULT 0,
    currency        char(3) NOT NULL DEFAULT 'UYU',
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT pk_event_products PRIMARY KEY (event_id, product_id),
    CONSTRAINT fk_event_products_event
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT,
    CONSTRAINT fk_event_products_product
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT ck_event_products_sale_price
        CHECK (sale_price >= 0),
    CONSTRAINT ck_event_products_currency
        CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_event_products_status
        CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

CREATE TABLE suppliers (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    name            varchar(200) NOT NULL,
    tax_id          varchar(50),
    phone           varchar(50),
    email           varchar(255),
    notes           text,
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ck_suppliers_name_not_blank
        CHECK (btrim(name) <> ''),
    CONSTRAINT ck_suppliers_status
        CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

-- ============================================================================
-- OPERACIONES: NEXO TRAZABLE
-- ============================================================================

CREATE TABLE operations (
    id                      uuid PRIMARY KEY DEFAULT uuidv7(),
    event_id                uuid NOT NULL,
    user_id                 uuid NOT NULL,
    type                    varchar(40) NOT NULL,
    status                  varchar(20) NOT NULL DEFAULT 'PENDING',
    source                  varchar(30) NOT NULL DEFAULT 'APP',
    idempotency_key         varchar(150) NOT NULL,
    effective_at            timestamptz NOT NULL DEFAULT now(),
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    reason                  text,
    notes                   text,
    reverses_operation_id   uuid,

    CONSTRAINT uq_operations_event_idempotency
        UNIQUE (event_id, idempotency_key),
    CONSTRAINT uq_operations_id_event
        UNIQUE (id, event_id),
    CONSTRAINT uq_operations_id_event_user
        UNIQUE (id, event_id, user_id),
    CONSTRAINT fk_operations_event
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT,
    CONSTRAINT fk_operations_event_user
        FOREIGN KEY (event_id, user_id)
        REFERENCES event_users(event_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT fk_operations_reversal_same_event
        FOREIGN KEY (reverses_operation_id, event_id)
        REFERENCES operations(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT ck_operations_type_not_blank
        CHECK (btrim(type) <> ''),
    CONSTRAINT ck_operations_source_not_blank
        CHECK (btrim(source) <> ''),
    CONSTRAINT ck_operations_idempotency_not_blank
        CHECK (btrim(idempotency_key) <> ''),
    CONSTRAINT ck_operations_status
        CHECK (status IN ('PENDING', 'CONFIRMED', 'REVERSED', 'CANCELLED', 'FAILED')),
    CONSTRAINT ck_operations_not_self_reverse
        CHECK (reverses_operation_id IS NULL OR reverses_operation_id <> id)
);

-- ============================================================================
-- VENTAS
-- ============================================================================

CREATE TABLE sales (
    id                  uuid PRIMARY KEY DEFAULT uuidv7(),
    operation_id        uuid NOT NULL,
    event_id            uuid NOT NULL,
    user_id             uuid NOT NULL,
    status              varchar(20) NOT NULL DEFAULT 'PENDING',
    subtotal            numeric(18,4) NOT NULL,
    discount            numeric(18,4) NOT NULL DEFAULT 0,
    total               numeric(18,4) NOT NULL,
    currency            char(3) NOT NULL DEFAULT 'UYU',
    created_at          timestamptz NOT NULL DEFAULT now(),
    confirmed_at        timestamptz,

    CONSTRAINT uq_sales_operation UNIQUE (operation_id),
    CONSTRAINT uq_sales_id_event UNIQUE (id, event_id),
    CONSTRAINT fk_sales_operation_same_context
        FOREIGN KEY (operation_id, event_id, user_id)
        REFERENCES operations(id, event_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT ck_sales_status
        CHECK (status IN ('PENDING', 'CONFIRMED', 'REVERSED', 'CANCELLED')),
    CONSTRAINT ck_sales_subtotal
        CHECK (subtotal >= 0),
    CONSTRAINT ck_sales_discount
        CHECK (discount >= 0 AND discount <= subtotal),
    CONSTRAINT ck_sales_total
        CHECK (total >= 0 AND total = subtotal - discount),
    CONSTRAINT ck_sales_currency
        CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE TABLE sale_items (
    id                  uuid PRIMARY KEY DEFAULT uuidv7(),
    sale_id             uuid NOT NULL,
    event_id            uuid NOT NULL,
    product_id          uuid NOT NULL,
    quantity            numeric(18,3) NOT NULL,
    unit_price          numeric(18,4) NOT NULL,
    line_total          numeric(18,4) NOT NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT fk_sale_items_sale_same_event
        FOREIGN KEY (sale_id, event_id)
        REFERENCES sales(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sale_items_event_product
        FOREIGN KEY (event_id, product_id)
        REFERENCES event_products(event_id, product_id) ON DELETE RESTRICT,
    CONSTRAINT ck_sale_items_quantity
        CHECK (quantity > 0),
    CONSTRAINT ck_sale_items_unit_price
        CHECK (unit_price >= 0),
    CONSTRAINT ck_sale_items_line_total
        CHECK (line_total = round(quantity * unit_price, 4))
);

-- ============================================================================
-- CUENTAS FINANCIERAS Y COBROS
-- ============================================================================

CREATE TABLE accounts (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    event_id        uuid NOT NULL,
    name            varchar(150) NOT NULL,
    type            varchar(30) NOT NULL,
    currency        char(3) NOT NULL DEFAULT 'UYU',
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_accounts_event_name UNIQUE (event_id, name),
    CONSTRAINT uq_accounts_id_event UNIQUE (id, event_id),
    CONSTRAINT fk_accounts_event
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT,
    CONSTRAINT ck_accounts_name_not_blank
        CHECK (btrim(name) <> ''),
    CONSTRAINT ck_accounts_type
        CHECK (type IN ('CASH', 'BANK', 'QR', 'DEBIT', 'CREDIT', 'OTHER')),
    CONSTRAINT ck_accounts_currency
        CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_accounts_status
        CHECK (status IN ('ACTIVE', 'CLOSED'))
);

CREATE TABLE payments (
    id                  uuid PRIMARY KEY DEFAULT uuidv7(),
    operation_id        uuid NOT NULL,
    sale_id             uuid NOT NULL,
    event_id            uuid NOT NULL,
    account_id          uuid,
    method              varchar(20) NOT NULL,
    amount              numeric(18,4) NOT NULL,
    currency            char(3) NOT NULL DEFAULT 'UYU',
    status              varchar(20) NOT NULL DEFAULT 'PENDING',
    external_reference  varchar(200),
    created_at          timestamptz NOT NULL DEFAULT now(),
    confirmed_at        timestamptz,
    settled_at          timestamptz,

    CONSTRAINT fk_payments_operation_same_event
        FOREIGN KEY (operation_id, event_id)
        REFERENCES operations(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payments_sale_same_event
        FOREIGN KEY (sale_id, event_id)
        REFERENCES sales(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payments_account_same_event
        FOREIGN KEY (account_id, event_id)
        REFERENCES accounts(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT ck_payments_method
        CHECK (method IN ('CASH', 'DEBIT', 'CREDIT', 'QR', 'TRANSFER', 'OTHER')),
    CONSTRAINT ck_payments_amount
        CHECK (amount > 0),
    CONSTRAINT ck_payments_currency
        CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_payments_status
        CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'REFUNDED', 'CANCELLED')),
    CONSTRAINT ck_payments_dates
        CHECK (
            (confirmed_at IS NULL OR confirmed_at >= created_at)
            AND (settled_at IS NULL OR confirmed_at IS NULL OR settled_at >= confirmed_at)
        )
);

-- ============================================================================
-- INVENTARIO: ESTADO ACTUAL + HISTORIAL
-- ============================================================================

CREATE TABLE inventory_states (
    event_id            uuid NOT NULL,
    product_id          uuid NOT NULL,
    quantity            numeric(18,3) NOT NULL DEFAULT 0,
    version             bigint NOT NULL DEFAULT 0,
    last_movement_id    uuid,
    updated_at          timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT pk_inventory_states PRIMARY KEY (event_id, product_id),
    CONSTRAINT fk_inventory_states_event_product
        FOREIGN KEY (event_id, product_id)
        REFERENCES event_products(event_id, product_id) ON DELETE RESTRICT,
    CONSTRAINT ck_inventory_states_version
        CHECK (version >= 0)
    -- No se impone quantity >= 0: la política de stock negativo sigue pendiente.
);

CREATE TABLE inventory_movements (
    id                      uuid PRIMARY KEY DEFAULT uuidv7(),
    operation_id            uuid NOT NULL,
    event_id                uuid NOT NULL,
    product_id              uuid NOT NULL,
    user_id                 uuid NOT NULL,
    type                    varchar(40) NOT NULL,
    quantity_delta          numeric(18,3) NOT NULL,
    quantity_before         numeric(18,3) NOT NULL,
    quantity_after          numeric(18,3) NOT NULL,
    sequence                bigint NOT NULL,
    previous_movement_id    uuid,
    effective_at            timestamptz NOT NULL,
    created_at              timestamptz NOT NULL DEFAULT now(),
    reason                  text,

    CONSTRAINT uq_inventory_movements_resource_sequence
        UNIQUE (event_id, product_id, sequence),
    CONSTRAINT uq_inventory_movements_id_resource
        UNIQUE (id, event_id, product_id),
    CONSTRAINT fk_inventory_movements_operation_same_context
        FOREIGN KEY (operation_id, event_id, user_id)
        REFERENCES operations(id, event_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT fk_inventory_movements_event_product
        FOREIGN KEY (event_id, product_id)
        REFERENCES event_products(event_id, product_id) ON DELETE RESTRICT,
    CONSTRAINT fk_inventory_movements_previous_same_resource
        FOREIGN KEY (previous_movement_id, event_id, product_id)
        REFERENCES inventory_movements(id, event_id, product_id) ON DELETE RESTRICT,
    CONSTRAINT ck_inventory_movements_type_not_blank
        CHECK (btrim(type) <> ''),
    CONSTRAINT ck_inventory_movements_delta_nonzero
        CHECK (quantity_delta <> 0),
    CONSTRAINT ck_inventory_movements_sequence
        CHECK (sequence > 0),
    CONSTRAINT ck_inventory_movements_arithmetic
        CHECK (quantity_after = quantity_before + quantity_delta),
    CONSTRAINT ck_inventory_movements_not_self_previous
        CHECK (previous_movement_id IS NULL OR previous_movement_id <> id)
);

ALTER TABLE inventory_states
    ADD CONSTRAINT fk_inventory_states_last_movement_same_resource
    FOREIGN KEY (last_movement_id, event_id, product_id)
    REFERENCES inventory_movements(id, event_id, product_id)
    ON DELETE RESTRICT;

-- ============================================================================
-- FINANZAS: ESTADO ACTUAL + HISTORIAL
-- ============================================================================

CREATE TABLE financial_states (
    account_id          uuid PRIMARY KEY,
    event_id            uuid NOT NULL,
    balance             numeric(18,4) NOT NULL DEFAULT 0,
    version             bigint NOT NULL DEFAULT 0,
    last_movement_id    uuid,
    updated_at          timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT uq_financial_states_account_event UNIQUE (account_id, event_id),
    CONSTRAINT fk_financial_states_account_same_event
        FOREIGN KEY (account_id, event_id)
        REFERENCES accounts(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT ck_financial_states_version
        CHECK (version >= 0)
);

CREATE TABLE financial_movements (
    id                      uuid PRIMARY KEY DEFAULT uuidv7(),
    operation_id            uuid NOT NULL,
    event_id                uuid NOT NULL,
    account_id              uuid NOT NULL,
    user_id                 uuid NOT NULL,
    type                    varchar(40) NOT NULL,
    amount_delta            numeric(18,4) NOT NULL,
    balance_before          numeric(18,4) NOT NULL,
    balance_after           numeric(18,4) NOT NULL,
    sequence                bigint NOT NULL,
    previous_movement_id    uuid,
    effective_at            timestamptz NOT NULL,
    created_at              timestamptz NOT NULL DEFAULT now(),
    reason                  text,

    CONSTRAINT uq_financial_movements_account_sequence
        UNIQUE (account_id, sequence),
    CONSTRAINT uq_financial_movements_id_account
        UNIQUE (id, account_id),
    CONSTRAINT fk_financial_movements_operation_same_context
        FOREIGN KEY (operation_id, event_id, user_id)
        REFERENCES operations(id, event_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT fk_financial_movements_account_same_event
        FOREIGN KEY (account_id, event_id)
        REFERENCES accounts(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT fk_financial_movements_previous_same_account
        FOREIGN KEY (previous_movement_id, account_id)
        REFERENCES financial_movements(id, account_id) ON DELETE RESTRICT,
    CONSTRAINT ck_financial_movements_type_not_blank
        CHECK (btrim(type) <> ''),
    CONSTRAINT ck_financial_movements_delta_nonzero
        CHECK (amount_delta <> 0),
    CONSTRAINT ck_financial_movements_sequence
        CHECK (sequence > 0),
    CONSTRAINT ck_financial_movements_arithmetic
        CHECK (balance_after = balance_before + amount_delta),
    CONSTRAINT ck_financial_movements_not_self_previous
        CHECK (previous_movement_id IS NULL OR previous_movement_id <> id)
);

ALTER TABLE financial_states
    ADD CONSTRAINT fk_financial_states_last_movement_same_account
    FOREIGN KEY (last_movement_id, account_id)
    REFERENCES financial_movements(id, account_id)
    ON DELETE RESTRICT;

-- ============================================================================
-- AUDITORÍA ADMINISTRATIVA BÁSICA
-- ============================================================================

CREATE TABLE audit_log (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    event_id        uuid,
    actor_user_id   uuid NOT NULL,
    action          varchar(80) NOT NULL,
    entity_type     varchar(80) NOT NULL,
    entity_id       uuid,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,

    CONSTRAINT fk_audit_log_event
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT,
    CONSTRAINT fk_audit_log_actor
        FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT ck_audit_log_action_not_blank
        CHECK (btrim(action) <> ''),
    CONSTRAINT ck_audit_log_entity_type_not_blank
        CHECK (btrim(entity_type) <> '')
);

-- ============================================================================
-- ÍNDICES DE CONSULTA
-- Las PK/UNIQUE ya crean sus índices; aquí solo se agregan accesos frecuentes.
-- ============================================================================

CREATE INDEX idx_event_users_user
    ON event_users (user_id, event_id);

CREATE INDEX idx_event_products_product
    ON event_products (product_id, event_id);

CREATE INDEX idx_operations_event_created
    ON operations (event_id, created_at DESC);

CREATE INDEX idx_operations_event_status
    ON operations (event_id, status, created_at DESC);

CREATE INDEX idx_sales_event_created
    ON sales (event_id, created_at DESC);

CREATE INDEX idx_sale_items_sale
    ON sale_items (sale_id);

CREATE INDEX idx_payments_sale
    ON payments (sale_id, created_at);

CREATE INDEX idx_payments_event_status
    ON payments (event_id, status, created_at DESC);

CREATE INDEX idx_inventory_movements_operation
    ON inventory_movements (operation_id);

CREATE INDEX idx_inventory_movements_effective
    ON inventory_movements (event_id, product_id, effective_at DESC);

CREATE INDEX idx_financial_movements_operation
    ON financial_movements (operation_id);

CREATE INDEX idx_financial_movements_effective
    ON financial_movements (account_id, effective_at DESC);

CREATE INDEX idx_audit_log_event_time
    ON audit_log (event_id, occurred_at DESC);

CREATE INDEX idx_audit_log_actor_time
    ON audit_log (actor_user_id, occurred_at DESC);

-- ============================================================================
-- TRIGGERS updated_at
-- ============================================================================

CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_events_updated_at
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_event_products_updated_at
BEFORE UPDATE ON event_products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_suppliers_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_operations_updated_at
BEFORE UPDATE ON operations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_accounts_updated_at
BEFORE UPDATE ON accounts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_inventory_states_updated_at
BEFORE UPDATE ON inventory_states
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_financial_states_updated_at
BEFORE UPDATE ON financial_states
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- INMUTABILIDAD DEL HISTORIAL
-- ============================================================================

CREATE TRIGGER trg_inventory_movements_immutable
BEFORE UPDATE OR DELETE ON inventory_movements
FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();

CREATE TRIGGER trg_financial_movements_immutable
BEFORE UPDATE OR DELETE ON financial_movements
FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();

CREATE TRIGGER trg_audit_log_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();

-- ============================================================================
-- VISTAS BÁSICAS DE CONSULTA
-- ============================================================================

CREATE VIEW v_inventory_current AS
SELECT
    s.event_id,
    s.product_id,
    p.sku,
    p.name AS product_name,
    p.unit,
    s.quantity,
    s.version,
    s.last_movement_id,
    s.updated_at
FROM inventory_states s
JOIN products p ON p.id = s.product_id;

CREATE VIEW v_financial_current AS
SELECT
    s.event_id,
    s.account_id,
    a.name AS account_name,
    a.type AS account_type,
    a.currency,
    s.balance,
    s.version,
    s.last_movement_id,
    s.updated_at
FROM financial_states s
JOIN accounts a ON a.id = s.account_id;

-- ============================================================================
-- ESTRATEGIA DE CONCURRENCIA (DOCUMENTACIÓN EJECUTABLE COMO COMENTARIO)
-- ============================================================================
-- Al registrar una venta, el backend debe abrir UNA transacción y bloquear cada
-- inventory_states afectado antes de calcular quantity_before/after:
--
--   BEGIN;
--   SELECT *
--     FROM more_price.inventory_states
--    WHERE event_id = :event_id
--      AND product_id = :product_id
--    FOR UPDATE;
--
-- Luego debe, dentro de la misma transacción:
--   - validar stock según la política vigente;
--   - crear operation/sale/sale_items;
--   - insertar inventory_movements;
--   - actualizar inventory_states (quantity, version, last_movement_id);
--   - registrar payment(s);
--   - bloquear financial_states de las cuentas afectadas con FOR UPDATE;
--   - insertar financial_movements;
--   - actualizar financial_states;
--   - confirmar la operación;
--   COMMIT;
--
-- Cualquier error debe producir ROLLBACK. La idempotencia se apoya además en
-- UNIQUE(event_id, idempotency_key) de operations.

COMMIT;
