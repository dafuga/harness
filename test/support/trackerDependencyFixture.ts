import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../src/services/projects-sessions/TrackerSupervisorService';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { expect } from '../verificationExpect';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

const activeId = 'r4pexvxzcs';
const dependencyId = 't23q83hsvn';
const openDependencyId = 'openpr0001';
const checkNote =
	'PR #2260, setup:3 build:shell failed, log /tmp/af6d15e8.log, next: rebase and land PR #2260';
const malformedReason = `waiting on ${dependencyId} (PR #2261 adding $hub alias) before landing PR #2260`;
const compoundReason = `waiting on ${dependencyId} and release approval`;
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
		expect(items.get(activeId).blocked_reason).toBe(`waiting on ${dependencyId}`);
		const activeNotes = items.get(activeId).notes_log.map(({ text }) => text);
		expect(activeNotes).toHaveLength(3);
		expect(activeNotes[0]).toBe(`blocked: waiting on ${dependencyId}`);
		// An uncheckpointed pending wait routes to its owner once instead of a stall retro.
		expect(activeNotes[1]).toContain('watchdog dependency-wait:');
		expect(activeNotes[1]).toContain('pending');
		expect(activeNotes[1]).toContain('Owner: Chief of Staff');
		expect(activeNotes[2]).toBe(checkNote);
		expect(start).not.toHaveBeenCalled();
		await action(runtime, dependencyId, 'done', { note: 'PR #2261 merged' });
		await expect.poll(() => items.get(activeId).status).toBe('in_progress');
		await expect.poll(() => start.mock.calls.length).toBe(1);
		expect(start.mock.calls[0][0].run.item_id).toBe(activeId);
		const settledTicks = tick.mock.calls.length + 3;
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(settledTicks);
		expect(start).toHaveBeenCalledTimes(1);
		expect(items.get(activeId).blocked_reason).toBeNull();
		assertPreservedBlocks(items);
	} finally {
		abort.abort();
		await running;
		database.close();
	}
}

function assertPreservedBlocks(items: TrackerItemReadRepository) {
	for (const id of [
		'openwait01',
		'compound01',
		'malformed1',
		'ambiguous1',
		'unanswered',
		'paused0001',
		'held000001'
	])
		expect(items.get(id).status, id).toBe('blocked');
	expect(items.get('malformed1').blocked_reason).toBe(malformedReason);
	expect(items.get('compound01').blocked_reason).toBe(compoundReason);
	for (const [id, holdText] of [
		['paused0001', 'Never auto-launch'],
		['held000001', 'Task added with --later until 2026-11-26T02:00:00.000Z']
	] as const) {
		const notes = items
			.get(id)
			.notes_log.map(({ text }) => text)
			.filter((text) => text.includes('manual follow-up required'));
		expect(notes, id).toEqual([
			`dependency ${dependencyId} is done; release held (${holdText}); manual follow-up required`
		]);
	}
}

async function seedDependencies(runtime: TrackerNativeRuntimeService) {
	for (const itemId of [dependencyId, openDependencyId, 'ambdep0001', 'ambdep0002'])
		runtime.store.appendLocal({ itemId, fields: { title: itemId } });
	await action(runtime, 'ambdep0001', 'done', { note: 'One prefix match complete' });
	const blockers: Record<string, { reason: string; note?: string; warn?: boolean }> = {
		[activeId]: { reason: `waiting on ${dependencyId}`, note: checkNote },
		openwait01: { reason: `waiting on ${openDependencyId}` },
		compound01: { reason: compoundReason, warn: true },
		malformed1: { reason: malformedReason, warn: true },
		ambiguous1: { reason: 'waiting on ambdep' },
		unanswered: { reason: `waiting on ${dependencyId}` },
		paused0001: { reason: `waiting on ${dependencyId}` },
		held000001: { reason: `waiting on ${dependencyId}` }
	};
	for (const [itemId, { reason, note, warn }] of Object.entries(blockers)) {
		runtime.store.appendLocal({
			itemId,
			fields: {
				title: itemId,
				kind: 'task',
				project: 'harness',
				computer: primary,
				created_by: primary,
				...(itemId === 'paused0001' && { schedule_never: 1 }),
				...(itemId === 'held000001' && {
					schedule_off: 1,
					schedule_hold_reason: 'Task added with --later'
				})
			}
		});
		const { headers, data } = await action(runtime, itemId, 'block', {
			reason,
			...(note && { note })
		});
		if (warn) {
			expect(headers.get('x-tracker-dependency-warning'), itemId).toContain(
				`waiting on ${dependencyId}`
			);
			expect(data.dependency_warning, itemId).toContain(`waiting on ${dependencyId}`);
		} else {
			expect(headers.get('x-tracker-dependency-warning'), itemId).toBeNull();
			expect(data.dependency_warning, itemId).toBeUndefined();
		}
	}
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
	return {
		headers: result.headers,
		data: (await result.json()) as Record<string, unknown>
	};
}
