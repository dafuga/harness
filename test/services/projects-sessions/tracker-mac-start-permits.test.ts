import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { trackerJobsLease } from '../../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import {
	recordTrackerStartOutcome,
	runMacStartPermits
} from '../../../src/services/projects-sessions/tracker-node-service/trackerMacStartPermits';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';
import { authority, synced } from '../../support/trackerJobsAuthority';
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

function fallbackPolicy(now: () => number) {
	return fixturePolicy(now, {
		node: primary,
		hub: true,
		pickModel: () => ({
			rung: { id: 'ember', cli: 'muse', model: 'muse-ember-1.1', effort: 'max', pinned: false },
			kind: 'task',
			reason: 'default Ember'
		}),
		mapFallback: (_item, run) =>
			run.model === 'muse-ember-1.1'
				? {
						rung: {
							id: 'opus',
							cli: 'claude',
							model: 'claude-opus-4-6',
							effort: 'medium',
							pinned: false
						},
						kind: 'task',
						reason: 'fallback: billing (HTTP 402)'
					}
				: null
	});
}

async function runSynthetic402Fallback(
	data: Awaited<ReturnType<typeof synced>>,
	now: () => number,
	record: ReturnType<typeof recordTrackerStartOutcome>
) {
	const repo = new TrackerDispatchRepository(data.runtime.store, { now });
	data.runtime.store.appendLocal({
		itemId: 'zjhteppppp',
		fields: {
			title: 'dafuga/stepwise #1: map',
			kind: 'task',
			status: 'open',
			computer: primary,
			auto: 'tok-4710',
			launch_source: 'due'
		}
	});
	const dispatcher = new TrackerDispatcherService(repo, fallbackPolicy(now));
	const claimed = await dispatcher.claim('zjhteppppp', 'tok-4710');
	expect(claimed.status).toBe('start');
	if (claimed.status !== 'start') return;
	const failed402 = await dispatcher.record('zjhteppppp', claimed.run, {
		type: 'monitor',
		session: 'exited',
		exitCode: 1,
		reason: 'Error: Muse HTTP 402 billing_error'
	});
	expect(failed402.status).toBe('recorded');
	if (failed402.status !== 'recorded' || !failed402.retry) return;
	expect(failed402.retry).toMatchObject({ auto_token: 'tok-4710', attempt: 2 });
	expect(await record('zjhteppppp', 'tok-4710', data.signal, 2)).toMatchObject({
		status: 'allowed'
	});
	expect(await record('zjhteppppp', 'tok-4710', data.signal, 2)).toMatchObject({
		status: 'duplicate',
		recordedBy: primary
	});
	const prepared = await dispatcher.prepare('zjhteppppp', failed402.retry);
	expect(prepared.status).toBe('start');
	if (prepared.status !== 'start') return;
	const exhausted = await dispatcher.record('zjhteppppp', prepared.run, {
		type: 'monitor',
		session: 'exited',
		exitCode: 1,
		reason: 'synthetic fallback exhausted'
	});
	expect(exhausted.status).toBe('recorded');
	expect(repo.readSnapshot('zjhteppppp').item).toMatchObject({ status: 'blocked' });
}

test('MOCK attempt-level start receipts admit one fallback after synthetic 402 and separate duplicate from stale lease', async () => {
	let clock = 1_800_000_000_000;
	const now = () => clock;
	const hub = authority(now);
	const data = await synced(now);
	try {
		const lease = trackerJobsLease(data.runtime, hub.link, now, ['starts']);
		const term = (await lease.refresh(data.signal))!;
		const record = recordTrackerStartOutcome(data.runtime, hub.link, lease.owner, term);
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 1)).toMatchObject({
			status: 'allowed'
		});
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 1)).toMatchObject({
			status: 'duplicate',
			recordedBy: primary
		});
		await runSynthetic402Fallback(data, now, record);
		clock += 35_000;
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 3)).toMatchObject({
			status: 'denied'
		});
	} finally {
		await data.close();
	}
});
