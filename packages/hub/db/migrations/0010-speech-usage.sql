CREATE TABLE IF NOT EXISTS speech_daily_usage (
	actor_id TEXT NOT NULL,
	usage_day TEXT NOT NULL,
	used_seconds INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (actor_id, usage_day)
);
CREATE INDEX IF NOT EXISTS speech_daily_usage_day ON speech_daily_usage(usage_day);
-- rollback: DROP TABLE IF EXISTS speech_daily_usage;
