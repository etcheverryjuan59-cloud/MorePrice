BEGIN;

CREATE TABLE more_price.platform_admins (
    user_id uuid PRIMARY KEY REFERENCES more_price.users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
