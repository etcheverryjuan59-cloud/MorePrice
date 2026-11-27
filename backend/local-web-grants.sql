-- Local QA only. prepare-local-web.ps1 checks the cluster before running this transaction.
\getenv web_password MP_LOCAL_WEB_PASSWORD
BEGIN;
CREATE ROLE mp_demo_web LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'web_password';
GRANT CONNECT ON DATABASE more_price_test TO mp_demo_web;
GRANT USAGE ON SCHEMA more_price TO mp_demo_web;
SET LOCAL search_path = more_price, pg_catalog;
GRANT SELECT ON users, user_credentials, sessions, platform_admins, event_users,
    events, products, event_products, accounts, operations, sales, sale_items,
    payments, inventory_states, inventory_movements, financial_states, financial_movements TO mp_demo_web;
GRANT INSERT ON users, user_credentials, sessions, event_users, audit_log, operations, sales,
    sale_items, payments, inventory_states, inventory_movements, financial_movements TO mp_demo_web;
GRANT UPDATE (role) ON event_users TO mp_demo_web;
GRANT UPDATE (last_seen_at, revoked_at) ON sessions TO mp_demo_web;
GRANT UPDATE (status, confirmed_at) ON sales TO mp_demo_web;
GRANT UPDATE (status) ON operations TO mp_demo_web;
GRANT UPDATE (quantity, version, last_movement_id) ON inventory_states TO mp_demo_web;
GRANT UPDATE (balance, version, last_movement_id) ON financial_states TO mp_demo_web;
-- FOR SHARE on a relation requires UPDATE on at least one column.
GRANT UPDATE (updated_at) ON users, events, products, event_products, accounts TO mp_demo_web;
GRANT UPDATE (created_at) ON platform_admins TO mp_demo_web;
GRANT UPDATE (user_id) ON user_credentials TO mp_demo_web;
COMMIT;
