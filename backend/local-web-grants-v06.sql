-- Additive permissions for the dedicated local QA role, after migration v0.6.
-- No DELETE, TRUNCATE, DDL or modification of audit history is granted.
BEGIN;
GRANT SELECT ON more_price.customers, more_price.suppliers TO mp_demo_web;
GRANT SELECT (actor_user_id, action, metadata, entity_id, occurred_at)
    ON more_price.audit_log TO mp_demo_web;
GRANT INSERT (document_type, document, name, email, phone, address, notes, status),
    UPDATE (document_type, document, name, email, phone, address, notes, status, updated_at)
    ON more_price.customers TO mp_demo_web;
GRANT INSERT (name, legal_name, tax_id, address, email, contact_name, phone, notes, status),
    UPDATE (name, legal_name, tax_id, address, email, contact_name, phone, notes, status, updated_at)
    ON more_price.suppliers TO mp_demo_web;
GRANT INSERT (sku, name, description, unit, tax_rate, status),
    UPDATE (sku, name, description, unit, tax_rate, status, updated_at)
    ON more_price.products TO mp_demo_web;
GRANT INSERT (event_id, product_id, sale_price, currency, status),
    UPDATE (sale_price, currency, status, updated_at)
    ON more_price.event_products TO mp_demo_web;
COMMIT;
