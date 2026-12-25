import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { composeTrackerLinks } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { trackerTaskTable } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTaskTable';
import { fixture, noon } from './support/jobWorker';

test('a computer reports the table it pulled, and the Worker would accept it', async () => {
	const { mf, call, enable } = await fixture();
	const database = new DatabaseSync(':memory:');
	const options = {
		node: 'other',
		role: 'spoke' as const,
		now: () => noon,
		storage: { databaseId: () => 'synthetic-other' }
	};
	const { store } = new TrackerNativeRuntimeService(database, options);
	const stop = new AbortController();
	const receipts = async () =>
		((await (await call('/sync/model-status')).json()) as { receipts: unknown[] }).receipts;
	const [loop] = composeTrackerLinks(store, {
		...options,
		links: [
			{
				secret: 'mock-scoped-other',
				nodeScoped: true,
				pullWaitSeconds: 1,
				async transport({ method, pathAndQuery, body, headers }) {
					const request = { method, body, headers: { ...headers } };
					const reply = await mf.dispatchFetch('http://localhost' + pathAndQuery, request);
					if (!reply.ok) throw new Error(`${pathAndQuery} answered ${reply.status}`);
					return reply.json();
				}
			}
		]
	});
	let running: Promise<void> | undefined;
	try {
		await enable('model-status');
		const table = { deploy: 'sonnet:high', mapEmberEscapes: ['payments'] };
		// Routing is part of the hash and is not sent, so the computer must echo the hash.
		const routing = { taskRoutes: { simple: ['haiku:low'] } };
		const input = { table, routing, set_at: noon, operation: 'op-1' };
		expect((await call('/sync/model-status', input)).status).toBe(200);
		expect(await receipts()).toEqual([]);
		running = loop.run(stop.signal);
		const accepted = { node: 'other', version: 1, state: 'applied', would_accept: true };
		await vi.waitFor(async () => expect(await receipts()).toMatchObject([accepted]), 5000);
		expect(trackerTaskTable(store, undefined, noon)).toEqual(table);
	} finally {
		stop.abort();
		await running;
		database.close();
		await mf.dispose();
	}
});
