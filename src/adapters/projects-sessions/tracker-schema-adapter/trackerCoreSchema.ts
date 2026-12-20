// @harness-uid u_tzqekyfiyf

export const trackerCoreSchema = `
CREATE TABLE IF NOT EXISTS items(
	id TEXT PRIMARY KEY,
	kind TEXT, title TEXT, status TEXT, due TEXT, owner TEXT, agent TEXT, notes TEXT, parent TEXT,
	needs_daniel INTEGER NOT NULL DEFAULT 0, question TEXT, answer TEXT, answered_at TEXT, answered_by TEXT,
	resolved INTEGER NOT NULL DEFAULT 0, callback TEXT, deleted INTEGER NOT NULL DEFAULT 0,
	created_at TEXT, created_by TEXT, updated_at TEXT, blocked_reason TEXT,
	clocks TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS items_status ON items(status, deleted);
CREATE TABLE IF NOT EXISTS item_notes(
	item_id TEXT NOT NULL, hlc TEXT NOT NULL, node TEXT, text TEXT NOT NULL,
	PRIMARY KEY(item_id, hlc)
);
CREATE INDEX IF NOT EXISTS item_notes_hlc ON item_notes(hlc);
CREATE INDEX IF NOT EXISTS item_notes_answer_receipt ON item_notes(item_id, text)
	WHERE instr(text, 'Tracker answer ') = 1;
CREATE INDEX IF NOT EXISTS item_notes_ember_pr ON item_notes(text COLLATE NOCASE, item_id)
	WHERE instr(lower(text), 'ember pull request: https://github.com/') = 1;
CREATE TABLE IF NOT EXISTS ops(
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	op_id TEXT NOT NULL UNIQUE, item_id TEXT NOT NULL, fields TEXT NOT NULL,
	hlc TEXT NOT NULL, node TEXT NOT NULL, received_at INTEGER
);
CREATE INDEX IF NOT EXISTS ops_node ON ops(node, seq);
-- Local appends read max(hlc) under the write lock, including clocks from other nodes.
CREATE INDEX IF NOT EXISTS ops_hlc ON ops(hlc);
CREATE INDEX IF NOT EXISTS ops_workstream_evidence ON ops(item_id, hlc)
	WHERE json_type(fields, '$.status') IS NOT NULL OR json_type(fields, '$.workstream_evidence') IS NOT NULL;
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS agents(name TEXT PRIMARY KEY, target TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deliveries(
	key TEXT PRIMARY KEY, item_id TEXT, target_id TEXT, target TEXT NOT NULL, events TEXT,
	status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL,
	last_error TEXT, created_at INTEGER NOT NULL, done_at INTEGER
);
CREATE TABLE IF NOT EXISTS reminders(
	key TEXT PRIMARY KEY, item_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
	next_at INTEGER NOT NULL, pings INTEGER NOT NULL DEFAULT 0, last_ping INTEGER, created_at INTEGER NOT NULL
);
`;
