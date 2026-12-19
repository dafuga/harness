ALTER TABLE auth_native_exchanges ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0;

-- Rollback
-- ALTER TABLE auth_native_exchanges DROP COLUMN failed_attempts;
