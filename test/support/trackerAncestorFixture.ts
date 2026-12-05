import { DatabaseSync } from 'node:sqlite';
import { onTestFinished } from 'vitest';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

export const parent = 'parent0001';
const child = 'child00001';
export const grandchild = 'grandch001';
export const pause = 'Paused by Daniel 5 Dec: build work only through the map';

export function ancestorWorld() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const clock = { at: Date.parse('2026-12-05T10:00:00Z') };
	const now = () => (clock.at += 1000);
	const store = new TrackerPersistenceService(database, primary, { now });
	const repository = new TrackerDispatchRepository(store, {
		now,
		due: () => ({ enabled: true, paused: false })
	});
	const policy = { ...fixturePolicy(now), hub: true };
	const dispatcher = new TrackerDispatcherService(repository, policy);
	const write = (itemId: string, fields: Record<string, string | number | null>) =>
		store.appendLocal({ itemId, fields });
	const add = (itemId: string, fields: Record<string, string | number | null> = {}) =>
		write(itemId, { title: itemId, kind: 'task', status: 'open', agent: 'harness', ...fields });
	add(parent);
	add(child, { parent: 'parent' });
	add(grandchild, { parent: child });
	const notes = () =>
		database
			.prepare('SELECT text FROM item_notes WHERE item_id = ?')
			.all(grandchild)
			.map((row) => String(row.text))
			.filter((text) => text.startsWith('auto-launch skipped'));
	const queue = (token: string) =>
		write(grandchild, { auto: token, launch_target: primary, launch_source: 'automatic' });
	const pauseParent = () => write(parent, { status: 'blocked', blocked_reason: pause });
	return { database, store, repository, policy, dispatcher, write, notes, queue, pauseParent, now };
}
