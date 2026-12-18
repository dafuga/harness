CREATE TABLE cloud_grants (
 id TEXT PRIMARY KEY,
 code TEXT NOT NULL,
 public_key TEXT NOT NULL,
 poll_hash TEXT UNIQUE,
 pair_until INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 approved_at INTEGER,
 redeemed_at INTEGER,
 denied_at INTEGER,
 revoked_at INTEGER
);
CREATE INDEX cloud_grants_expiry ON cloud_grants(expires_at);
CREATE UNIQUE INDEX cloud_single_active ON cloud_grants((1))
 WHERE approved_at IS NOT NULL AND revoked_at IS NULL;
-- rollback: DROP TABLE cloud_grants;
