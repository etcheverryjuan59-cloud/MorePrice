BEGIN;

CREATE TABLE more_price.user_credentials (
    user_id uuid PRIMARY KEY REFERENCES more_price.users(id) ON DELETE RESTRICT,
    password_salt bytea NOT NULL CHECK (octet_length(password_salt) = 16),
    password_hash bytea NOT NULL CHECK (octet_length(password_hash) = 32)
);

CREATE TABLE more_price.sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id uuid NOT NULL REFERENCES more_price.users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (expires_at > created_at)
);

CREATE INDEX idx_sessions_active_user ON more_price.sessions (user_id) WHERE revoked_at IS NULL;

COMMIT;
