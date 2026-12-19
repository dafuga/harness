import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../src/services/projects-sessions/TrackerSupervisorService';
import { expect } from '../verificationExpect';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

const now = () => Date.parse('2026-11-25T02:00:00Z');
const upstream = 'stru0001';
const gateItem = 'gate0001';
const waiter = 'strwait1';
const gatedWaiter = 'strgate1';
const liveWaiter = 'strlive1';
const ambiguousWaiter = 'ambwait1';

async function action(
	runtime: TrackerNativeRuntimeService,
	id: string,
	name: string,
	body: Record<string, unknown>
) {
	const result = await runtime.items.handle(
		new Request(`http://tracker.test/items/${id}/${name}`, {
			method: 'POST',
			body: JSON.stringify(body)
		})
	);
	expect(result.status).toBe(200);
}

async function seedStructuredWaits(runtime: TrackerNativeRuntimeService, database: DatabaseSync) {
	ensureTrackerRunSchema(database);
	for (const itemId of [
		upstream,
		gateItem,
		waiter,
		gatedWaiter,
		liveWaiter,
		ambiguousWaiter,
		'ambstr01',
		'ambstr02'
	])
		runtime.store.appendLocal({ itemId, fields: { title: itemId } });
	await action(runtime, gateItem, 'block', { reason: 'waiting on vault route' });
	database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, queued_at, started_at)
			VALUES (201, ?, 'seed-token', 'ember', 'muse', 'muse-ember-1.1', 'running', ?, ?)`
		)
		.run(liveWaiter, now(), now());
	const recheck = new Date(now() + 3_600_000).toISOString();
	for (const [itemId, ref] of [
		[waiter, upstream],
		[liveWaiter, upstream],
		[ambiguousWaiter, 'ambstr']
	] as const) {
		await action(runtime, itemId, 'block', {
			reason: `waiting on ${ref} staging promotion`,
			on: ref,
			owner: 'Daniel',
			recheck
		});
	}
	await action(runtime, gatedWaiter, 'block', {
		reason: `waiting on ${upstream} with remaining gate ${gateItem}`,
		on: upstream,
		owner: 'Chief of Staff',
		recheck,
		gates: [gateItem]
	});
	return recheck;
}

function structuredRuntime(start: TrackerDispatchRunner['start']) {
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now,
		manualLaunch: true,
		dispatch: { policy: fixturePolicy(now), runner: { start, observe: async () => undefined } }
	});
	return { database, runtime };
}

export async function proveStructuredDependencyWaits() {
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: now() }
	}));
	const { database, runtime } = structuredRuntime(start);
	const abort = new AbortController();
	const tick = vi.fn(async () => {});
	let running: Promise<void> | undefined;
	const startedFor = (id: string) =>
		start.mock.calls.filter(([call]) => call.run.item_id === id).length;
	try {
		const recheck = await seedStructuredWaits(runtime, database);
		const items = new TrackerItemReadRepository(database, now);
		expect(items.get(waiter)).toMatchObject({
			status: 'blocked',
			blocked_on: upstream,
			blocked_owner: 'Daniel',
			blocked_recheck_at: recheck
		});
		running = new TrackerSupervisorService(runtime, {
			intervalMs: 5,
			ticks: { adapter: tick }
		}).run(abort.signal);
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(2);
		await action(runtime, upstream, 'done', { note: 'promotion verified' });
		await action(runtime, 'ambstr01', 'done', { note: 'one prefix match complete' });
		await expect.poll(() => items.get(waiter).status).toBe('in_progress');
		await expect.poll(() => startedFor(waiter)).toBe(1);
		expect(items.get(waiter).blocked_on).toBeUndefined();
		// The waiter with an already-live run is rechecked at wakeup and not launched twice;
		// the ambiguous waiter never resolves, even with one prefix match done.
		expect(items.get(liveWaiter).status).toBe('blocked');
		expect(startedFor(liveWaiter)).toBe(0);
		await verifyGatedLaunchRefused(runtime, items, startedFor);
		expect(items.get(ambiguousWaiter).status).toBe('blocked');
		database
			.prepare(
				`UPDATE runs SET state = 'finished', outcome = 'blocked', ended_at = ? WHERE id = 201`
			)
			.run(now());
		await expect.poll(() => items.get(liveWaiter).status).toBe('in_progress');
		await expect.poll(() => startedFor(liveWaiter)).toBe(1);
		const settledTicks = tick.mock.calls.length + 3;
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(settledTicks);
		expect(startedFor(waiter)).toBe(1);
		expect(startedFor(liveWaiter)).toBe(1);
		expect(items.get(ambiguousWaiter).status).toBe('blocked');
	} finally {
		abort.abort();
		await running;
		database.close();
	}
}

async function verifyGatedLaunchRefused(
	runtime: TrackerNativeRuntimeService,
	items: TrackerItemReadRepository,
	startedFor: (id: string) => number
) {
	expect(items.get(gatedWaiter).status).toBe('blocked');
	expect(startedFor(gatedWaiter)).toBe(0);
	const refusedLaunch = await runtime.items.handle(
		new Request(`http://tracker.test/items/${gatedWaiter}/launch`, {
			method: 'POST',
			body: '{}'
		})
	);
	expect(refusedLaunch.status).toBe(409);
	expect((await refusedLaunch.json()).error).toContain(gateItem);
}
