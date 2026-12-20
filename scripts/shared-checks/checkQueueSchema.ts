import type { Database } from 'bun:sqlite';

const schemaStatements = [
	`CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, priority INTEGER NOT NULL, base_priority INTEGER, request TEXT NOT NULL, result TEXT, notified INTEGER NOT NULL DEFAULT 0)`,
	`CREATE INDEX IF NOT EXISTS requests_waiting ON requests(priority) WHERE result IS NULL`,
	`CREATE TABLE IF NOT EXISTS cache (tree TEXT NOT NULL, check_id TEXT NOT NULL, PRIMARY KEY(tree, check_id))`,
	`CREATE TABLE IF NOT EXISTS queue_progress (key TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
	`CREATE TABLE IF NOT EXISTS plans (tree TEXT NOT NULL, base TEXT NOT NULL, version INTEGER NOT NULL, plan TEXT NOT NULL, PRIMARY KEY(tree, base, version))`,
	`CREATE TRIGGER IF NOT EXISTS requests_keep_cancellation BEFORE UPDATE OF result ON requests WHEN json_extract(OLD.result, '$.status') = 'cancelled' BEGIN SELECT RAISE(IGNORE); END`
];

/** Create base queue tables and indexes one statement at a time so readonly errors surface clearly. */
export function ensureQueueSchema(db: Database): void {
	for (const statement of schemaStatements) db.exec(statement);
}
