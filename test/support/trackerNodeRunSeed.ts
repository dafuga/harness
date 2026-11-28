import { DatabaseSync } from 'node:sqlite';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

export function seedTrackerNodeRun({ config }: TrackerNodeFixture, state = 'running') {
	const database = new DatabaseSync(config.database);
	try {
		const store = new TrackerPersistenceService(database, config.node);
		new TrackerDispatchRepository(store);
		store.appendLocal({
			itemId: 'spokerun22',
			fields: {
				title: 'Synthetic running spoke item',
				status: 'in_progress',
				kind: 'task',
				auto: 'spoke-token'
			}
		});
		const now = Date.now();
		database
			.prepare(
				`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, queued_at, started_at)
			VALUES (22, 'spokerun22', 'spoke-token', 'sol', 'codex', 'gpt-6.2-sol', ?, ?, ?)`
			)
			.run(state, now, state === 'running' ? now : null);
	} finally {
		database.close();
	}
}
