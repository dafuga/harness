-- @harness-generated tasks-api-v1
-- Owner-scoped Hub Tasks projection and control outbox.
-- Rollback for a separately approved migration: DROP TABLE IF EXISTS hub_task_control; DROP TABLE IF EXISTS hub_tasks;
CREATE TABLE IF NOT EXISTS hub_tasks (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	title TEXT NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('open', 'active', 'blocked', 'waiting', 'done', 'paused', 'cancelled')),
	project TEXT,
	assigned_agent TEXT,
	assigned_at INTEGER,
	latest_note TEXT,
	latest_note_at INTEGER,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_tasks_owner_updated ON hub_tasks (owner_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hub_tasks_owner_status ON hub_tasks (owner_id, status, updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS hub_task_control (
	owner_id TEXT NOT NULL,
	request_id TEXT NOT NULL,
	task_id TEXT NOT NULL,
	assigned_agent TEXT NOT NULL,
	action TEXT NOT NULL CHECK (action IN ('pause', 'resume', 'cancel', 'retry')),
	status TEXT NOT NULL CHECK (status IN ('queued', 'applied', 'refused', 'unconfirmed')),
	created_at INTEGER NOT NULL,
	claimed_at INTEGER,
	PRIMARY KEY (owner_id, request_id)
);
CREATE INDEX IF NOT EXISTS hub_task_control_pending ON hub_task_control (owner_id, status, claimed_at, created_at);
