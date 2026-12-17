const timerSchemaSql = `
CREATE TABLE IF NOT EXISTS timer_push_state(
	id TEXT PRIMARY KEY,
	sent TEXT NOT NULL DEFAULT '[]',
	last_sent_at INTEGER,
	hold_until INTEGER,
	failures INTEGER NOT NULL DEFAULT 0,
	last_error TEXT
);
CREATE TABLE IF NOT EXISTS timer_reminders(
	reminder_key TEXT PRIMARY KEY,
	item_id TEXT NOT NULL,
	remind_at INTEGER NOT NULL,
	status TEXT NOT NULL,
	pings INTEGER NOT NULL DEFAULT 0,
	next_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS timer_recurring(
	item_id TEXT PRIMARY KEY,
	spec TEXT NOT NULL,
	last_occurrence TEXT
);
CREATE TABLE IF NOT EXISTS job_fences(
	job TEXT PRIMARY KEY,
	owner_role TEXT NOT NULL DEFAULT 'off',
	generation INTEGER NOT NULL DEFAULT 0,
	holder TEXT,
	expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS job_fence_effects(
	job TEXT NOT NULL,
	operation TEXT NOT NULL,
	owner TEXT NOT NULL,
	generation INTEGER NOT NULL,
	result TEXT NOT NULL,
	recorded_at INTEGER NOT NULL,
	PRIMARY KEY(job, operation)
);
`;

/** Initialize durable SQLite tables for the timer dispatcher and per-job fence. */
export function initializeTimerTables(storage: DurableObjectStorage): void {
	storage.transactionSync(() => {
		storage.sql.exec(timerSchemaSql);
	});
}
