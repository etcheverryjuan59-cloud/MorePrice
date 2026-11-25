\set ON_ERROR_STOP on
BEGIN;

ALTER TABLE more_price.operations
    ADD COLUMN request_fingerprint bytea,
    ADD CONSTRAINT ck_operations_request_fingerprint_sha256
        CHECK (octet_length(request_fingerprint) = 32);

COMMENT ON COLUMN more_price.operations.request_fingerprint IS
    'SHA-256 en binario de la solicitud normalizada. NULL para operaciones sin huella registrada.';

COMMIT;
