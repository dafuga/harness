import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { primary } from '../../support/trackerDispatcherFixture';

test('launch --force keeps a pending manual launch token that has no run yet', async () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		manualLaunch: true,
		planLaunch: (fields, current) => ({
			...fields,
			...(current?.auto ? { auto: current.auto } : {}),
			launch_target: primary
		})
	});
	runtime.store.appendLocal({
		itemId: 'pend111111',
		fields: { title: 'Pending launch', project: 'Harness', kind: 'task', status: 'open' }
	});
	const launch = (body: object) =>
		runtime.items.handle(
			new Request('http://fixture/items/pend111111/launch', {
				method: 'POST',
				body: JSON.stringify(body)
			})
		);
	const first = await launch({});
	expect(first.status).toBe(200);
	const launched = await first.json();
	const forced = await launch({ force: true });
	expect(forced.status).toBe(200);
	expect(await forced.json()).toMatchObject({
		auto: launched.auto,
		notes_log: launched.notes_log
	});
});
