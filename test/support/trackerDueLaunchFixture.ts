import { vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { queueIdleWork } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { expect } from '../verificationExpect';
import { nativeTrackerArgs } from '../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import {
	dispatcherFixture,
	fixturePolicy,
	primary,
	recorded,
	runFixture,
	sampleId,
	sampleToken,
	started
} from './trackerDispatcherFixture';

export async function verifyStartedRecoveryBeforeDue() {
	const fixture = dispatcherFixture({ item: { due: '2026-11-22' } });
	const { service, changeItem, writeRun, policy, runs } = fixture;
	const { run } = await runFixture(fixture);
	changeItem({ status: 'in_progress' });
	writeRun({ ...run, state: 'finished', outcome: 'abandoned', ended_at: policy.now() });
	const token = 'resume-owned-work';
	const recovery = await service.request(sampleId, {
		source: 'recovery',
		token,
		expectedAuto: sampleToken
	});
	expect(recovery, JSON.stringify(recovery)).toMatchObject({
		status: 'requested',
		intent: { source: 'recovery', token }
	});
	expect(await service.prepare(sampleId, runs().at(-1)!)).toMatchObject({ status: 'start' });
}

export async function verifyRetryHeldUntilDue() {
	const failed = { type: 'startup-failed', reason: 'synthetic bad startup' } as const;
	const attempt = async (status: 'open' | 'in_progress') => {
		const fixture = dispatcherFixture({ item: { due: '2026-11-22', status } });
		await fixture.service.request(sampleId, { source: 'manual', token: sampleToken });
		const { run } = started(await fixture.service.claim(sampleId, sampleToken));
		const { retry } = recorded(await fixture.service.record(sampleId, run, failed));
		return { ...fixture, retry };
	};
	const { service, changeItem, runs, retry } = await attempt('open');
	expect(retry, 'a future due time must keep the retry').toMatchObject({ state: 'queued' });
	expect(await service.prepare(sampleId, retry!)).toEqual({
		status: 'held',
		reason: 'item is not due'
	});
	changeItem({ due: '2026-11-20' });
	expect(await service.prepare(sampleId, runs().at(-1)!)).toMatchObject({ status: 'start' });
	// Started work is continued by recovery, which a queued retry would block until the due time.
	expect((await attempt('in_progress')).retry).toBeUndefined();
}

export async function sweepIdleWork(
	runtime: TrackerNativeRuntimeService,
	id: string,
	signal: AbortSignal
) {
	const items = new TrackerItemReadRepository(runtime.store.database, runtime.now);
	await queueIdleWork(
		runtime.store,
		{
			rows: items.list({ status: 'all', limit: -1 }),
			snapshot: { host: runtime.store.node, now: runtime.now(), panes: [], items: [], runs: [] },
			dispatch: runtime.dispatch!,
			minutes: 120
		},
		signal
	);
	return items.getStored(id).auto;
}

export async function verifyNeverAutoLaunch(
	runtime: TrackerNativeRuntimeService,
	id: string,
	action: 'set' | 'clear'
) {
	const args = action === 'set' ? ['unlaunch', id, '--never'] : ['launch', 'on', id];
	const { path, method } = nativeTrackerArgs(args).request;
	const response = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid${path}`, { method })
	);
	expect(response.status).toBe(200);
	const item = await response.json();
	expect(item).toMatchObject({ kind: 'task', schedule_off: action === 'set' });
	if (action === 'set') {
		expect(item).not.toHaveProperty('next_step');
		expect(item.schedule_hold).toEqual({ reason: 'Never auto-launch', until: null });
	}
}

export async function trackerDueLaunchAction(
	runtime: TrackerNativeRuntimeService,
	id: string,
	verb: string
) {
	const response = await runtime.items.handle(
		new Request(`http://tracker-fixture.invalid/items/${id}/${verb}`, {
			method: 'POST',
			body: '{}'
		})
	);
	expect(response?.status).toBe(200);
}

const declinedReason =
	'Tracker host declined the reserved launch (Antigravity sign-in or the requested model is unavailable on this host)';
const fallbackRung = { id: 'sonnet', cli: 'claude' as const, model: 'claude-sonnet-5-5' };
const geminiPick = () => ({
	rung: { id: 'gemini', cli: 'gemini' as const, model: 'gemini-4-hydrogen' },
	kind: 'normal',
	reason: 'fixture'
});

export async function verifyDeclinedHostTransfer(now: number, signal: AbortSignal) {
	const db = new DatabaseSync(':memory:');
	try {
		const start = vi
			.fn<TrackerDispatchRunner['start']>()
			.mockResolvedValueOnce({ type: 'startup-failed', reason: declinedReason });
		const runtime = new TrackerNativeRuntimeService(db, {
			node: primary,
			role: 'hub',
			now: () => now,
			manualLaunch: true,
			dispatch: {
				policy: fixturePolicy(() => now, {
					pickModel: geminiPick,
					retryModel: () => fallbackRung,
					chooseHost: () => ({
						node: start.mock.calls.length > 0 ? 'harbor-mbp-2' : primary,
						why: 'alternate host'
					})
				}),
				runner: { start, observe: async () => undefined }
			}
		});
		runtime.store.appendLocal({
			itemId: 'declhost01',
			fields: {
				title: 'Declined host transfer',
				kind: 'task',
				status: 'open',
				project: 'harness',
				computer: primary,
				auto: 'decl-tok',
				launch_source: 'automatic',
				launch_target: primary
			}
		});
		await runtime.scheduler!.tick(signal);
		expect(start).toHaveBeenCalledTimes(1);
		expect(
			db.prepare('SELECT computer, launch_target, status FROM items WHERE id = ?').get('declhost01')
		).toEqual({
			computer: 'harbor-mbp-2',
			launch_target: 'harbor-mbp-2',
			status: 'open'
		});
		expect(db.prepare('SELECT state, outcome FROM runs ORDER BY id').all()).toEqual([
			{ state: 'finished', outcome: 'rejected' },
			{ state: 'finished', outcome: 'rejected' }
		]);
		expectDeclinedBounceBlocked(runtime, db, now);
	} finally {
		db.close();
	}
}

function expectDeclinedBounceBlocked(
	runtime: TrackerNativeRuntimeService,
	db: DatabaseSync,
	now: number
) {
	runtime.store.appendLocal({
		itemId: 'declhost01',
		fields: {
			title: 'Declined host transfer',
			kind: 'task',
			status: 'open',
			project: 'harness',
			computer: 'harbor-mbp-2',
			auto: 'decl-tok-2',
			launch_source: 'automatic',
			launch_target: 'harbor-mbp-2'
		}
	});
	expect(db.prepare('SELECT id FROM runs WHERE item_id = ?').all('declhost01')).toHaveLength(2);
	const secondTransfer = new TrackerDispatchRepository(runtime.store, {
		now: () => now
	}).transferDeclinedLaunch({
		id: 'declhost01',
		token: 'decl-tok-2',
		target: primary,
		reason: 'would ping-pong back to primary'
	});
	expect(secondTransfer).toBe(false);
}
