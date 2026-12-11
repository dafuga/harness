import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../src/services/projects-sessions/TrackerSupervisorService';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { expect } from '../verificationExpect';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

const activeId = 'active0001';
const dependencyId = 'depset0001';
const now = () => Date.parse('2026-11-25T02:00:00Z');

export async function proveCompletedDependencies() {
	const database = new DatabaseSync(':memory:');
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: now() }
	}));
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now,
		dispatch: { policy: fixturePolicy(now), runner: { start, observe: async () => undefined } }
	});
	const abort = new AbortController();
	const tick = vi.fn(async () => {});
	let running: Promise<void> | undefined;
	try {
		await seedDependencies(runtime);
		const items = new TrackerItemReadRepository(database, now);
		running = new TrackerSupervisorService(runtime, {
			intervalMs: 5,
			ticks: { adapter: tick }
		}).run(abort.signal);
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(2);
		expect(items.get(activeId).status).toBe('blocked');
		expect(start).not.toHaveBeenCalled();
		await action(runtime, dependencyId, 'done', { note: 'Dependency complete' });
		await expect.poll(() => items.get(activeId).status).toBe('in_progress');
		await expect.poll(() => start.mock.calls.length).toBe(1);
		expect(start.mock.calls[0][0].run.item_id).toBe(activeId);
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(tick.mock.calls.length + 2);
		expect(start).toHaveBeenCalledTimes(1);
		expect(items.get(activeId).blocked_reason).toBeNull();
		expect(items.get('compound01').status).toBe('blocked');
		expect(items.get('ambiguous1').status).toBe('blocked');
		expect(items.get('unanswered').status).toBe('blocked');
		expect(items.get('paused0001').status).toBe('in_progress');
	} finally {
		abort.abort();
		await running;
		database.close();
	}
}

async function seedDependencies(runtime: TrackerNativeRuntimeService) {
	const blockers = {
		[activeId]: 'waiting on depset',
		compound01: 'waiting on depset and release approval',
		ambiguous1: 'waiting on ambdep',
		unanswered: 'waiting on depset0001',
		paused0001: 'waiting on depset0001'
	};
	for (const [itemId, reason] of Object.entries(blockers)) {
		runtime.store.appendLocal({
			itemId,
			fields: {
				title: itemId,
				kind: 'task',
				project: 'harness',
				computer: primary,
				created_by: primary,
				...(itemId === 'paused0001' && { schedule_never: 1 })
			}
		});
		await action(runtime, itemId, 'block', { reason });
	}
	for (const itemId of [dependencyId, 'ambdep0001', 'ambdep0002'])
		runtime.store.appendLocal({ itemId, fields: { title: itemId } });
	await action(runtime, 'ambdep0001', 'done', { note: 'One prefix match complete' });
	runtime.store.appendLocal({
		itemId: 'unanswered',
		actor: 'Chief of Staff',
		fields: { needs_daniel: 1, question: 'Can this proceed?' }
	});
}

async function action(
	runtime: TrackerNativeRuntimeService,
	id: string,
	name: string,
	body: Record<string, string>
) {
	const result = await runtime.items.handle(
		new Request(`http://tracker.test/items/${id}/${name}`, {
			method: 'POST',
			body: JSON.stringify(body)
		})
	);
	expect(result.status).toBe(200);
}
