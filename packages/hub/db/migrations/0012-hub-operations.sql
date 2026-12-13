-- @harness-generated operation-api-v1
-- Owner-scoped Hub read-operation tables with explicit sanitized columns (no raw secrets).
-- Rollback for a separately approved migration: DROP TABLE IF EXISTS hub_plans; DROP TABLE IF EXISTS hub_vault_requests; DROP TABLE IF EXISTS hub_agents; DROP TABLE IF EXISTS hub_needs_you; DROP TABLE IF EXISTS hub_scheduled; DROP TABLE IF EXISTS hub_reminders;

CREATE TABLE IF NOT EXISTS hub_plans (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	title TEXT NOT NULL,
	project TEXT,
	state TEXT NOT NULL,
	stage TEXT,
	steps_done INTEGER NOT NULL,
	steps_total INTEGER NOT NULL,
	steps_json TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_plans_owner_updated_at ON hub_plans (owner_id, updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS hub_vault_requests (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	agent TEXT NOT NULL,
	task_label TEXT NOT NULL,
	status TEXT NOT NULL,
	safe_outcome TEXT,
	requested_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_vault_requests_owner_updated_at ON hub_vault_requests (owner_id, updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS hub_agents (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	name TEXT NOT NULL,
	state TEXT NOT NULL,
	machine TEXT,
	model TEXT,
	current_task TEXT,
	session_count INTEGER NOT NULL,
	task_count INTEGER NOT NULL,
	latest_message TEXT,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_agents_owner_updated_at ON hub_agents (owner_id, updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS hub_needs_you (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	item_id TEXT NOT NULL,
	agent_id TEXT NOT NULL,
	title TEXT NOT NULL,
	question TEXT NOT NULL,
	options_json TEXT NOT NULL,
	confirm_kind TEXT,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_needs_you_owner_created_at ON hub_needs_you (owner_id, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS hub_scheduled (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	title TEXT NOT NULL,
	source TEXT NOT NULL,
	due_state TEXT NOT NULL,
	due_at INTEGER NOT NULL,
	agent TEXT,
	machine TEXT,
	recurrence TEXT,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_scheduled_owner_due_at ON hub_scheduled (owner_id, due_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS hub_reminders (
	owner_id TEXT NOT NULL,
	id TEXT NOT NULL,
	item_id TEXT NOT NULL,
	title TEXT NOT NULL,
	scope TEXT NOT NULL,
	armed_at INTEGER NOT NULL,
	due_at INTEGER NOT NULL,
	receipt_state TEXT,
	updated_at INTEGER NOT NULL,
	synced_at INTEGER NOT NULL,
	PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS hub_reminders_owner_due_at ON hub_reminders (owner_id, due_at ASC, id ASC);
