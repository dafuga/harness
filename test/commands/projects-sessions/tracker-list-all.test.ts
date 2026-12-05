import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

test('list --all returns every item beyond the 500 row default', () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, 'fixture-node');
	for (let index = 0; index < 503; index += 1) {
		store.appendLocal({
			itemId: `item${String(index).padStart(6, '0')}`,
			fields: { title: `Fixture ${index}`, kind: 'task', status: 'open' }
		});
	}
	const items = new TrackerItemReadRepository(database);
	const listed = (args: string[]) => {
		const { path } = nativeTrackerArgs(args).request;
		return items.list(Object.fromEntries(new URL(path, 'http://tracker').searchParams));
	};

	expect(listed(['list'])).toHaveLength(500);
	expect(listed(['list', '--all', '--json'])).toHaveLength(503);
	expect(listed(['list', '--all', '--kind', 'sonnet'])).toEqual(
		listed(['list', '--limit', '503', '--kind', 'sonnet'])
	);
	expect(() => nativeTrackerArgs(['list', '--all', '--limit', '5'])).toThrow(
		'--all conflicts with --limit'
	);
});
