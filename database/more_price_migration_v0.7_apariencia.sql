-- Preferencia de apariencia de las cuentas de Tuki.
ALTER TABLE more_price.users ADD COLUMN IF NOT EXISTS appearance text NOT NULL DEFAULT 'light'
    CHECK (appearance IN ('light', 'dark'));
