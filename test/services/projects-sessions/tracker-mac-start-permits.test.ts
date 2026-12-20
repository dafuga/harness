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
import {
	authority,
	failRunAfterSession,
	synced,
	synthetic402Policy
} from '../../support/trackerJobsAuthority';
import { mockRelayHub } from '../../support/trackerMacStartPermitsFixture';
import { setupJobsRuntimeStartGuard } from '../../support/trackerJobsStartGuardFixture';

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

async function runSynthetic402Fallback(
	data: Awaited<ReturnType<typeof synced>>,
	clock: { now: () => number; step: (ms: number) => void },
	record: ReturnType<typeof recordTrackerStartOutcome>
) {
	const repo = new TrackerDispatchRepository(data.runtime.store, {
		now: clock.now,
		due: () => ({ enabled: true, paused: false, adapterDue: true, localDue: true })
	});
	data.runtime.store.appendLocal({
		itemId: 'zjhteppppp',
		fields: {
			title: 'dafuga/stepwise #1: map',
			kind: 'task',
			status: 'open',
			computer: primary,
			due: '2026-01-01T09:00:00.000Z',
			auto: 'tok-4710',
			launch_source: 'due',
			launch_target: primary
		}
	});
	const dispatcher = new TrackerDispatcherService(repo, synthetic402Policy(clock.now));
	const claimed = await dispatcher.claim('zjhteppppp', 'tok-4710');
	expect(claimed.status).toBe('start');
	if (claimed.status !== 'start') return;
	const failed402 = await failRunAfterSession(
		dispatcher,
		claimed,
		'Error: Muse HTTP 402 billing_error',
		clock.now()
	);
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
	clock.step(16_000);
	const prepared = await dispatcher.prepare('zjhteppppp', failed402.retry);
	expect(prepared.status).toBe('start');
	if (prepared.status !== 'start') return;
	await failRunAfterSession(dispatcher, prepared, 'synthetic fallback exhausted', clock.now());
	expect(repo.readSnapshot('zjhteppppp').item).toMatchObject({ status: 'blocked' });
}

test('MOCK attempt-level start receipts admit one fallback after synthetic 402 and separate duplicate from stale lease', async () => {
	let time = 1_800_000_000_000;
	const clock = { now: () => time, step: (ms: number) => (time += ms) };
	const hub = authority(clock.now);
	const data = await synced(clock.now);
	try {
		const lease = trackerJobsLease(data.runtime, hub.link, clock.now, ['starts']);
		const term = (await lease.refresh(data.signal))!;
		const record = recordTrackerStartOutcome(data.runtime, hub.link, lease.owner, term);
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 1)).toMatchObject({
			status: 'allowed'
		});
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 1)).toMatchObject({
			status: 'duplicate',
			recordedBy: primary
		});
		await runSynthetic402Fallback(data, clock, record);
		clock.step(35_000);
		expect(await record('zjhteppppp', 'tok-4710', data.signal, 3)).toMatchObject({
			status: 'denied'
		});
	} finally {
		await data.close();
	}
});

test('MOCK trackerJobsRuntime admits attempt 1 and fallback attempt 2 once, blocks duplicate replay, and reports lease denial distinctly', async () => {
	const env = await setupJobsRuntimeStartGuard();
	try {
		await env.runFallback('x97gkt4834', 'tok-4834');
		expect(env.started).toEqual([
			{ itemId: 'x97gkt4834', token: 'tok-4834', attempt: 1 },
			{ itemId: 'x97gkt4834', token: 'tok-4834', attempt: 2 }
		]);
		const dupId = env.replayLatest('x97gkt4834');
		await env.tick();
		expect(env.started).toHaveLength(2);
		const dupReason = env.failureOf('x97gkt4834', dupId);
		expect(dupReason).toMatch(/duplicate|already recorded/i);
		expect(dupReason).toContain(primary);
		expect(dupReason).not.toMatch(/lease denied/i);
		env.clock.stepHub(35_000);
		env.seedDue('leasedeny1', 'tok-lease-deny');
		await env.tick();
		expect(env.started).toHaveLength(2);
		expect(env.failureOf('leasedeny1')).toMatch(/lease denied/i);
		expect(env.failureOf('leasedeny1')).not.toMatch(/duplicate|already recorded/i);
	} finally {
		await env.close();
	}
});
