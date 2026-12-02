-- MORE PRICE — migración v0.6
-- Aprobada por el titular el 02/12/2026. Solo agrega: no modifica ni borra datos existentes.
--  1) Tabla de clientes (catálogo global, como los productos).
--  2) Proveedores: razón social, dirección y persona de contacto; RUT único cuando existe.
--  3) Productos: tasa de IVA aplicable al facturar (Uruguay: 22, 10 o 0). El precio de venta NO incluye IVA.
-- Nota: los proveedores existentes quedan sin dirección/contacto/razón social (NULL). La importación exige esos datos para altas nuevas; no se completan datos inventados.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE more_price.customers (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    document_type   varchar(10) NOT NULL DEFAULT 'OTRO',
    document        varchar(50),
    name            varchar(200) NOT NULL,
    email           varchar(255),
    phone           varchar(50),
    address         varchar(300),
    notes           text,
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ck_customers_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT ck_customers_document_type CHECK (document_type IN ('RUT', 'CI', 'DNI', 'OTRO')),
    CONSTRAINT ck_customers_document_not_blank CHECK (document IS NULL OR btrim(document) <> ''),
    CONSTRAINT ck_customers_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

-- Un mismo documento no puede repetirse para el mismo tipo
CREATE UNIQUE INDEX uq_customers_document
    ON more_price.customers (document_type, document)
    WHERE document IS NOT NULL;

ALTER TABLE more_price.suppliers
    ADD COLUMN legal_name   varchar(200),
    ADD COLUMN address      varchar(300),
    ADD COLUMN contact_name varchar(150),
    ADD CONSTRAINT ck_suppliers_legal_name_not_blank CHECK (legal_name IS NULL OR btrim(legal_name) <> ''),
    ADD CONSTRAINT ck_suppliers_contact_name_not_blank CHECK (contact_name IS NULL OR btrim(contact_name) <> '');

-- RUT/RUC único cuando se informa (falla de forma segura si ya hubiera duplicados)
CREATE UNIQUE INDEX uq_suppliers_tax_id
    ON more_price.suppliers (tax_id)
    WHERE tax_id IS NOT NULL;

ALTER TABLE more_price.products
    ADD COLUMN tax_rate numeric(5,2) NOT NULL DEFAULT 22,
    ADD CONSTRAINT ck_products_tax_rate CHECK (tax_rate IN (0, 10, 22));

COMMIT;
