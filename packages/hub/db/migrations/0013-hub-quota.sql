-- Owner-scoped Hub quota projection table (additive).
-- Rollback for a separately approved migration: DROP TABLE IF EXISTS hub_quota;
CREATE TABLE IF NOT EXISTS hub_quota (
	owner_id TEXT NOT NULL,
	quota_json TEXT,
	quota_usage_json TEXT,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id)
);
