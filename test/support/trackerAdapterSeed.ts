import type { DatabaseSync } from 'node:sqlite';

export const adapterSourceId = 'github:example/widgets';
export const adapterEnabledAt = 10_000;

export function seedLegacySource(database: DatabaseSync): void {
	database.exec(`
		CREATE TABLE IF NOT EXISTS adapter_runner(
			slot INTEGER PRIMARY KEY CHECK(slot = 1), node TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS adapter_sources(
			id TEXT PRIMARY KEY, config TEXT NOT NULL, enabled_at INTEGER NOT NULL, cursor INTEGER NOT NULL,
			paused INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, last_run INTEGER, last_error TEXT
		);
		CREATE TABLE IF NOT EXISTS adapter_links(
			source_id TEXT NOT NULL, external_id TEXT NOT NULL, external_key TEXT NOT NULL, item_id TEXT NOT NULL,
			remote_state TEXT, events_after INTEGER NOT NULL, owned INTEGER NOT NULL, sync_pending INTEGER NOT NULL,
			PRIMARY KEY(source_id, external_id)
		);
		CREATE TABLE IF NOT EXISTS adapter_events(
			source_id TEXT NOT NULL, external_id TEXT NOT NULL, event_id TEXT NOT NULL,
			PRIMARY KEY(source_id, external_id, event_id)
		);
	`);
	const config = {
		id: adapterSourceId,
		type: 'github',
		target: 'example/widgets',
		kind: 'task',
		agent: 'fixture',
		project: 'fixture',
		computer: 'auto',
		owner: null,
		model: null,
		auto_launch: 'unlabeled',
		include_labels: [],
		exclude_labels: [],
		enabled_at: adapterEnabledAt
	};
	database
		.prepare(
			`
		INSERT OR IGNORE INTO adapter_sources(id, config, enabled_at, cursor) VALUES (?, ?, ?, ?)
	`
		)
		.run(adapterSourceId, JSON.stringify(config), adapterEnabledAt, adapterEnabledAt);
}
