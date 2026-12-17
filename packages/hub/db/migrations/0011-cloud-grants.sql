CREATE TABLE cloud_grants (
  id TEXT PRIMARY KEY,
  code_hash TEXT UNIQUE,
  poll_hash TEXT UNIQUE,
  lease_hash TEXT UNIQUE,
  repository TEXT NOT NULL,
  scope TEXT NOT NULL,
  pair_until INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  approved_at INTEGER,
  denied_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX cloud_grants_expiry ON cloud_grants(expires_at);
CREATE INDEX cloud_grants_pairing ON cloud_grants(pair_until);
-- rollback: DROP TABLE cloud_grants;
