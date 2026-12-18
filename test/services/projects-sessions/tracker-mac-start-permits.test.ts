import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerJobsLease } from '../../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import { runMacStartPermits } from '../../../src/services/projects-sessions/tracker-node-service/trackerMacStartPermits';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';
import { mockRelayHub } from '../../support/trackerMacStartPermitsFixture';

const otherSpoke = 'dcnuc3';

async function setupLeasedMac(
	hub: ReturnType<typeof mockRelayHub>,
	macDb: DatabaseSync,
	stop: AbortController
) {
	let duePaused = false;
	const errors = vi.fn();
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: Date.now() }
	}));
	const macData = new TrackerNativeRuntimeService(macDb, {
		node: primary,
		role: 'spoke',
		links: [hub.link],
		hostEffectsHeld: true
	});
	const syncLoop = macData.runLinks(stop.signal);
	await expect.poll(() => macData.spokeStatus()).toMatchObject({ connected: true });
	const lease = trackerJobsLease(macData, hub.link, Date.now, ['starts']);
	const term = (await lease.refresh(stop.signal))!;
	expect(term.grants.has('starts')).toBe(true);
	const jobsRuntime = new TrackerNativeRuntimeService(macDb, {
		node: primary,
		role: 'hub',
		ownsJob: (job) => term.grants.has(job),
		dispatch: {
			policy: fixturePolicy(Date.now, { node: primary }),
			scheduleDue: true,
			due: () => ({ enabled: true, paused: duePaused, adapterDue: true, localDue: true }),
			runner: { start, observe: async () => undefined }
		}
	});
	const relay = runMacStartPermits(
		macData,
		jobsRuntime,
		{ link: hub.link, owner: lease.owner, term },
		errors
	);
	return {
		macData,
		errors,
		setPaused: (value: boolean) => (duePaused = value),
		close: async () => {
			stop.abort();
			lease.stop();
			await Promise.allSettled([relay, syncLoop]);
		}
	};
}

test('MOCK leased primary Mac serves real native grantDuePermission and automatic permits', async () => {
	const hub = mockRelayHub(Date.now);
	const macDb = new DatabaseSync(':memory:');
	const mac = await setupLeasedMac(hub, macDb, new AbortController());
	const ask = hub.requestPermit;
	try {
		mac.macData.store.appendLocal({
			itemId: 'due-native-1',
			fields: {
				title: 'Native due task',
				kind: 'task',
				status: 'open',
				project: 'harness',
				computer: secondary,
				created_by: secondary,
				due: '2026-01-01T09:00:00.000Z',
				auto: 'tok-due-1',
				launch_source: 'due',
				launch_target: secondary
			}
		});
		expect(await ask('due', 'due-native-1', 'tok-due-1', otherSpoke)).toBe(false);
		expect(await ask('due', 'due-native-1', 'wrong-token', secondary)).toBe(false);
		expect(await ask('due', 'due-native-1', 'tok-due-1', secondary)).toBe(true);
		expect(await ask('due', 'due-native-1', 'tok-due-1', secondary)).toBe(false);
		expect(await ask('automatic', 'due-native-1', 'tok-due-1', otherSpoke)).toBe(false);
		expect(await ask('automatic', 'due-native-1', 'tok-due-1', secondary)).toBe(true);
		expect(await ask('automatic', 'due-native-1', 'tok-due-1', secondary)).toBe(false);
		const race = await Promise.all([
			ask('automatic', 'auto-race-1', 'tok-auto-1', secondary),
			ask('automatic', 'auto-race-1', 'tok-auto-1', otherSpoke)
		]);
		expect(race.sort()).toEqual([false, true]);
		mac.setPaused(true);
		expect(await ask('automatic', 'paused-1', 'tok-paused-1', secondary)).toBe(false);
		await mac.close();
		expect(mac.errors).not.toHaveBeenCalled();
	} finally {
		await mac.close();
		macDb.close();
	}
});
