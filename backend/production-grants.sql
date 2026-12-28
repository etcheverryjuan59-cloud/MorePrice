-- Solo en la base dedicada de Tuki y con el rol de aplicación ya creado.
-- La provisión del administrador y de su evento la realiza el propietario.
GRANT USAGE ON SCHEMA more_price TO tuki_web;
SET LOCAL search_path = more_price, pg_catalog;
GRANT SELECT ON users, user_credentials, sessions, platform_admins, event_users,
  events, products, event_products, accounts, operations, sales, sale_items, payments,
  inventory_states, inventory_movements, financial_states, financial_movements,
  customers, suppliers TO tuki_web;
GRANT SELECT (event_id,actor_user_id,action,entity_type,entity_id,metadata,occurred_at)
  ON audit_log TO tuki_web;
GRANT INSERT ON users, user_credentials, sessions, event_users, audit_log, operations,
  sales, sale_items, payments, inventory_states, inventory_movements,
  financial_movements, suppliers, customers, products, event_products TO tuki_web;
GRANT UPDATE (role) ON event_users TO tuki_web;
GRANT UPDATE (last_seen_at,revoked_at) ON sessions TO tuki_web;
GRANT UPDATE (status,confirmed_at) ON sales TO tuki_web;
GRANT UPDATE (status) ON operations TO tuki_web;
GRANT UPDATE (quantity,version,last_movement_id) ON inventory_states TO tuki_web;
GRANT UPDATE (balance,version,last_movement_id) ON financial_states TO tuki_web;
GRANT UPDATE (sale_price,currency,status,updated_at) ON event_products TO tuki_web;
GRANT UPDATE (sku,name,description,unit,tax_rate,status,updated_at) ON products TO tuki_web;
GRANT UPDATE (document_type,document,name,email,phone,address,notes,status,updated_at) ON customers TO tuki_web;
GRANT UPDATE (name,legal_name,tax_id,address,email,contact_name,phone,notes,status,updated_at) ON suppliers TO tuki_web;
-- Los bloqueos FOR SHARE requieren UPDATE en al menos una columna.
GRANT UPDATE (updated_at) ON events,accounts TO tuki_web;
GRANT UPDATE (appearance,status) ON users TO tuki_web;
GRANT UPDATE (created_at) ON platform_admins TO tuki_web;
GRANT UPDATE (user_id) ON user_credentials TO tuki_web;
