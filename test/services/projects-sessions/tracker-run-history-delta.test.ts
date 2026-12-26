import { expect, test } from 'vitest';
import { composeTrackerTelemetry } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerTelemetry';
import type { Parts } from './tracker-run-history-delta.test.types';

test('sends changed runs only, and all of them after an outage, a wiped hub or an hour', async () => {
	let at = 0;
	let hubId = 'first';
	let offline = false;
	let sent: unknown[] = [];
	const runs = [
		{ id: 1, state: 'done' },
		{ id: 2, state: 'running' }
	];
	const telemetry = composeTrackerTelemetry(
		{ getMeta: () => hubId } as unknown as Parts[0],
		{
			activeLocal: () => [],
			latestLocalRunId: () => 2,
			exportLocal: () => runs
		} as unknown as Parts[1],
		{
			node: 'spoke',
			now: () => at,
			dispatch: { telemetry: { sample: () => ({}) } },
			links: [
				{
					secret: 'fixture-secret-fixture-secret-32',
					transport: async (request: { body?: string }) => {
						if (offline) throw new Error('offline');
						sent = JSON.parse(request.body!).runs;
						return { ok: true, machines: [] };
					}
				}
			]
		} as unknown as Parts[2],
		{ machines: { localHostWork: () => [], ingest: () => {} } } as unknown as Parts[3]
	);
	const exchange = async () => {
		at += 60_000;
		sent = [];
		await telemetry.tick!(new AbortController().signal);
		return sent;
	};
	expect(await exchange()).toEqual(runs);
	expect(await exchange()).toEqual([]);
	runs[1] = { id: 2, state: 'done' };
	expect(await exchange()).toEqual([runs[1]]);
	offline = true;
	await expect(exchange()).rejects.toThrow();
	offline = false;
	expect(await exchange()).toEqual(runs);
	hubId = 'wiped';
	expect(await exchange()).toEqual(runs);
	expect(await exchange()).toEqual([]);
	at += 3_600_000;
	expect(await exchange()).toEqual(runs);
});
