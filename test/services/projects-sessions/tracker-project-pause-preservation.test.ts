import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { reopenAnswered } from '../../../src/services/agents-providers/tracker-dispatcher-service/runResume';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import { commitSharedCheckResumeOrHold } from '../../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyCommit';
import { recordSharedCheckDependencyBlock } from '../../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyStore';
import { trackerStallFields } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { seedEndedReceipt } from '../../support/trackerSessionRecoveryFixture';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const hour = 60 * 60_000;
const baseTime = Date.UTC(2026, 11, 24, 8, 0, 0);
const primary = 'daniel-primary-mbp';
const pauseReason = 'Automatic launch paused by operator';
const policy = {
	node: primary,
	timezone: 'UTC',
	now: () => baseTime,
	chooseHost: () => ({ node: primary, why: '' }),
	pickModel: () => ({ error: 'none' as const }),
	retryModel: () => null,
	admit: () => null
};

function openTracker(node: string, now: () => number) {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	ensureTrackerRunSchema(db);
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now,
		manualLaunch: true
	});
	const api = (path: string, body?: object, headers?: Record<string, string>) =>
		runtime.items.handle(
			new Request(`http://tracker.fixture${path}`, {
				method: 'POST',
				headers,
				body: JSON.stringify(body ?? {})
			})
		);
	const seed = (itemId: string, extra: Record<string, unknown>) =>
		runtime.store.appendLocal({
			itemId,
			fields: { title: `Task ${itemId}`, kind: 'task', computer: primary, ...extra }
		});
	return { db, runtime, api, seed, items: new TrackerItemReadRepository(db, now) };
}

test('explicit unlaunch pause survives abandoned run, 24h+ expiry, sync, and clears on deliberate resume', async () => {
	let clock = baseTime;
	const mac = openTracker(primary, () => clock);
	const nuc = openTracker('dcnuc3', () => clock);
	const id = 'synpau0001';
	mac.seed(id, { status: 'in_progress', project: 'alpha', auto: 'tok-1' });
	expect((await mac.api(`/items/${id}/unlaunch`)).status).toBe(200);
	seedEndedReceipt(mac.db, {
		itemId: id,
		now: clock,
		outcome: 'abandoned',
		reason: 'Managed tmux session disappeared'
	});
	const rows = mac.items.list();
	const issues = readTrackerSessionHealth(mac.runtime.store, rows, { panes: [], now: clock });
	await applyTrackerSessionHealth(
		mac.runtime.store,
		issues,
		{ now: clock, items: rows },
		new AbortController().signal
	);
	expect(mac.items.getStored(id)).toMatchObject({ status: 'open', schedule_off: true });

	clock = baseTime + 30 * hour;
	const held = { schedule_off: true, schedule_hold: { reason: pauseReason, until: null } };
	expect(mac.items.getStored(id)).toMatchObject(held);
	nuc.runtime.store.applyOps(mac.runtime.store.opsSince(0, 100));
	expect(nuc.items.getStored(id)).toMatchObject(held);

	expect((await mac.api(`/items/${id}/schedule-on`)).status).toBe(200);
	expect(mac.items.getStored(id).schedule_off).toBe(false);
	expect(mac.items.getStored(id).schedule_hold).toBeUndefined();
	nuc.runtime.store.applyOps(mac.runtime.store.opsSince(0, 100));
	expect(nuc.items.getStored(id).schedule_off).toBe(false);
});

test('explicit unlaunch and real parked_until expiry hold dependency release until expiry passes', () => {
	let clock = baseTime;
	const { runtime, seed, items } = openTracker(primary, () => clock);
	const parkUntil = new Date(baseTime + 48 * hour).toISOString();
	seed('depdone001', { status: 'done' });
	seed('depunla001', {
		status: 'blocked',
		blocked_on: 'depdone001',
		schedule_off: 1,
		schedule_hold_reason: pauseReason
	});
	seed('deppark001', { status: 'blocked', blocked_on: 'depdone001', parked_until: parkUntil });
	clock = baseTime + 30 * hour;
	releaseTrackerDependencies(runtime.store);
	expect(items.getStored('depunla001')).toMatchObject({ status: 'blocked', schedule_off: true });
	expect(items.getStored('deppark001')).toMatchObject({
		status: 'blocked',
		parked_until: parkUntil
	});
	clock = baseTime + 49 * hour;
	releaseTrackerDependencies(runtime.store);
	expect(items.getStored('depunla001').status).toBe('blocked');
	expect(items.getStored('deppark001').status).toBe('in_progress');
});

test('shared-check recheck honors ISO parked_until and resumes after real expiry', () => {
	const { runtime, seed, items } = openTracker(primary, () => baseTime);
	const parkUntil = new Date(baseTime + 48 * hour).toISOString();
	const id = 'scpark0001';
	seed(id, {
		status: 'blocked',
		blocked_reason: 'waiting on shared check',
		parked_until: parkUntil
	});
	const dep = {
		itemId: id,
		repo: 'org/synthetic',
		baseBranch: 'main',
		pr: 12,
		head: 'abc1234',
		owner: 'Chief of Staff',
		upstreamItemId: 'up000001',
		upstreamPr: 11
	};
	const record = recordSharedCheckDependencyBlock(runtime.store, dep, baseTime);
	const ctx = { mainSha: 'def5678', mergeCommitOid: null, autoLaunchPaused: false };
	const held = commitSharedCheckResumeOrHold(runtime.store, record, {
		...ctx,
		wakeupKey: 'w-before',
		at: baseTime + 10 * hour
	});
	expect(held).toMatchObject({ action: 'held', reason: expect.stringContaining('parked') });
	expect(items.getStored(id).status).toBe('blocked');
	const resumed = commitSharedCheckResumeOrHold(runtime.store, record, {
		...ctx,
		wakeupKey: 'w-after',
		at: baseTime + 49 * hour
	});
	expect(resumed.action).toBe('resumed');
	expect(items.getStored(id).status).toBe('in_progress');
});

test('abandoned or blocked run report on an explicitly paused item creates no retro', async () => {
	const hubDb = new DatabaseSync(':memory:');
	const spokeDb = new DatabaseSync(':memory:');
	onTestFinished(() => (hubDb.close(), spokeDb.close()));
	const hub = stallRetroRuntime(hubDb, () => baseTime);
	const spoke = new TrackerPersistenceService(spokeDb, 'dcnuc3', { now: () => baseTime });
	const stall = (id: string, run: string) =>
		spoke.appendLocal({
			itemId: id,
			fields: trackerStallFields('abandoned', 'Managed tmux session disappeared', run)
		});
	spoke.appendLocal({
		itemId: 'pausrun001',
		fields: {
			title: 'Paused',
			kind: 'task',
			status: 'open',
			schedule_off: 1,
			schedule_hold_reason: pauseReason
		}
	});
	stall('pausrun001', '901');
	spoke.appendLocal({
		itemId: 'blkrun0001',
		fields: {
			title: 'Blocked pause',
			kind: 'task',
			status: 'blocked',
			blocked_reason: 'paused by Daniel: synthetic'
		}
	});
	stall('blkrun0001', '902');
	hub.store.applyOps(spoke.opsSince(0, 100));
	const retros = async (id: string) =>
		(await (
			await hub.items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json()) as unknown[];
	expect(await retros('pausrun001')).toEqual([]);
	expect(await retros('blkrun0001')).toEqual([]);
});

test('answering a paused blocked item after 24h does not reopen or auto-resume it', async () => {
	let clock = baseTime;
	const { db, runtime, api, seed } = openTracker(primary, () => clock);
	const id = 'anspau0001';
	seed(id, {
		status: 'blocked',
		blocked_reason: 'Waiting on answer',
		needs_daniel: 1,
		resolved: 0,
		question: 'Proceed?',
		auto: 'old-token',
		launch_target: primary,
		schedule_off: 1,
		schedule_hold_reason: pauseReason
	});
	seedEndedReceipt(db, { itemId: id, now: clock, outcome: 'blocked', reason: 'Waiting on answer' });
	clock = baseTime + 30 * hour;
	expect(
		(await api(`/items/${id}/answer`, { answer: 'Yes' }, { 'x-tracker-as': 'Chief of Staff' }))
			.status
	).toBe(200);
	const snapshot = new TrackerDispatchRepository(runtime.store, {
		now: () => clock
	}).readSnapshot(id);
	const decision = reopenAnswered(snapshot, snapshot.runs.at(-1)!, { policy, now: clock });
	expect(decision.result.status).toBe('ignored');
});
