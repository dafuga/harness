import type { DatabaseSync } from 'node:sqlite';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { trackerHostReport } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostReport';
import { replayUrgentWorkstream } from '../../support/trackerUrgentWorkstreamFixture';

test('Tracker accepts workstream updates and queues only the eligible dependency’s stall', () =>
	replayUrgentWorkstream(verifyCliWorkstream));

async function verifyCliWorkstream({
	database,
	store,
	clock,
	now,
	parent,
	viewer,
	consumer,
	run,
	digest
}: Parameters<Parameters<typeof replayUrgentWorkstream>[0]>[0]) {
	const cli = trackerCli(database, store, clock);
	await configureWorkstream(cli, { parent, viewer, consumer });
	now(115);
	await cli(['unblock', viewer]);
	const { runner, receipt } = startObservedRun(database, store, clock, run(viewer, 'running'));

	now(119);
	const lifetime = new AbortController().signal;
	await runner({ type: 'monitor', session: 'live', activityAt: clock() }, receipt, lifetime);
	now(120);
	expect(digest().urgent_workstreams).toEqual([]);

	const send = vi.fn(async () => true);
	const cos = trackerCosRound(
		store,
		{ scan: async () => [], nudge: async () => false, send },
		{
			now: clock,
			local: () => []
		}
	);
	now(238);
	await runner(
		{ type: 'monitor', session: 'live', activityAt: receipt.started_at! + 4 * 60_000 },
		receipt,
		lifetime
	);
	await cos.run(lifetime, false);
	expect(send).not.toHaveBeenCalled();
	now(239);
	await cos.run(lifetime, false);
	expect(send).toHaveBeenCalledTimes(1);
	expect(cos.alerts()).toMatchObject([{ item_id: parent, kind: 'urgent-workstream-stalled' }]);
	expect(digest().daniel_decisions).toEqual([]);

	now(240);
	const evidence = await cli([
		'update',
		viewer,
		'--workstream-evidence',
		'Verified the exact #442 check on MB2'
	]);
	expect(evidence.status).toBe(200);
	await cos.run(lifetime, false);
	expect(cos.alerts()).toEqual([]);
	expect(send).toHaveBeenCalledTimes(1);
}

function trackerCli(database: DatabaseSync, store: TrackerPersistenceService, clock: () => number) {
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database, clock), {
		now: clock,
		planLaunch: (fields) => fields
	});
	return (args: string[]) => {
		const { path, method, body } = nativeTrackerArgs(args).request;
		return api.handle(
			new Request('http://fixture.invalid' + path, {
				method,
				body: body && JSON.stringify(body)
			})
		);
	};
}

async function configureWorkstream(
	cli: ReturnType<typeof trackerCli>,
	{ parent, viewer, consumer }: { parent: string; viewer: string; consumer: string }
) {
	const configuration = {
		review_at: '2026-11-27T23:00:00.000Z',
		dependencies: [
			{ id: viewer, action: 'Retry the exact #442 check' },
			{ id: consumer, action: 'Verify integrated acceptance' }
		]
	};
	const update = ['update', parent, '--workstream'];
	const invalid = await cli([
		...update,
		JSON.stringify({
			...configuration,
			dependencies: [configuration.dependencies[0], configuration.dependencies[0]]
		})
	]);
	expect(invalid.status).toBe(400);
	const configured = await cli([...update, JSON.stringify(configuration)]);
	expect(configured.status).toBe(200);
	expect(await configured.json()).toMatchObject({ workstream: configuration });
}

function startObservedRun(
	database: DatabaseSync,
	store: TrackerPersistenceService,
	clock: () => number,
	id: number
) {
	const receipt = database
		.prepare('SELECT * FROM runs WHERE id = ?')
		.get(id) as unknown as TrackerRunReceipt;
	const runner = trackerHostReport({
		store,
		now: clock,
		routeFor: () => undefined,
		driver: { inspect: async () => [], start: async () => ({ status: 'pending' }) }
	});
	return { runner, receipt };
}
