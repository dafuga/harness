-- 0014-non-owner-limits
-- Shared non-owner total pools for speech transcription (per UTC day) and sealed sync storage.
-- The configured owner never draws from these pools, so strangers cannot exhaust the owner's share.

CREATE TABLE IF NOT EXISTS speech_non_owner_daily_usage (
	usage_day TEXT NOT NULL PRIMARY KEY,
	used_seconds INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_non_owner_storage_usage (
	pool_key TEXT NOT NULL PRIMARY KEY,
	used_bytes INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

-- rollback: DROP TABLE IF EXISTS sync_non_owner_storage_usage; DROP TABLE IF EXISTS speech_non_owner_daily_usage;
