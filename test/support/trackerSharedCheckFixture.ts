import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerSupervisorService } from '../../src/services/projects-sessions/TrackerSupervisorService';
import type { SharedCheckDependencyRecheckPort } from '../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyRecheck.types';
import { recordSharedCheckDependencyBlock } from '../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyStore';
import { expect } from '../verificationExpect';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

export const anc54v = 'anc54v67nq';
export const t23q83 = 't23q83hsvn';
export const n1c8y9 = 'n1c8y97g4q';
export const prHead = 'a38f428a8f111111111111111111111111111111';
export const mergeSha = '2261aaaa00000000000000000000000000000001';
export const freshMainSha = '52066cfd5ac00000000000000000000000000002';
export const sharedCheckNow = () => Date.parse('2026-12-19T13:30:00Z');

export function seedAnc54vChain(store: TrackerPersistenceService) {
	for (const [id, title, status, blocked_reason] of [
		[anc54v, 'Harness: read several email accounts at once', 'in_progress', null],
		[t23q83, 'Fix missing $hub alias in shellViteConfig', 'blocked', `waiting on ${n1c8y9}`],
		[n1c8y9, 'Repair desktop project-overview smoke regression', 'in_progress', null]
	] as const) {
		store.appendLocal({
			itemId: id,
			fields: {
				title,
				kind: 'task',
				status,
				blocked_reason,
				project: 'harness',
				computer: primary,
				created_by: primary
			}
		});
	}
	return recordSharedCheckDependencyBlock(
		store,
		{
			itemId: anc54v,
			owner: 'Chief of Staff',
			repo: 'dafuga/harness',
			pr: 2273,
			head: prHead,
			upstreamItemId: t23q83,
			upstreamPr: 2261,
			baseBranch: 'main',
			blockedBaseSha: '6e766d2be5300000000000000000000000000000'
		},
		sharedCheckNow()
	);
}

export function markAnc54vUpstreamDone(store: TrackerPersistenceService) {
	store.appendLocal({ itemId: n1c8y9, fields: { status: 'done', blocked_reason: null } });
	store.appendLocal({ itemId: t23q83, fields: { status: 'done', blocked_reason: null } });
}

export function insertLiveRun(database: DatabaseSync, itemId: string, runId = 9001) {
	database
		.prepare(
			`INSERT INTO runs(id, item_id, rung, cli, model, state, queued_at, started_at, auto_token)
			VALUES (?, ?, 'gemini-4-neon', 'agy', 'gemini-4-neon', 'running', ?, ?, 'live-token')`
		)
		.run(runId, itemId, sharedCheckNow(), sharedCheckNow());
}

export function setPendingChiefReview(database: DatabaseSync, itemId: string) {
	database.prepare('UPDATE items SET chief_review = ? WHERE id = ?').run(
		JSON.stringify({
			mode: 'review',
			generation: 'g1',
			at: '2026-12-19T13:30:00.000Z',
			actor: 'harness',
			fields: { needs_daniel: 1, question: 'Approve?' }
		}),
		itemId
	);
}

export function createRecheckPort(
	overrides: Partial<SharedCheckDependencyRecheckPort> = {}
): SharedCheckDependencyRecheckPort {
	return {
		inspectUpstreamPull: vi.fn(async () => ({
			state: 'MERGED' as const,
			mergeCommitOid: mergeSha,
			baseBranch: 'main'
		})),
		readMainHead: vi.fn(async () => freshMainSha),
		recheckFreshMain: vi.fn(async ({ mainSha }) => ({ ok: true, mainSha })),
		...overrides
	};
}

export async function proveSupervisorSharedCheckRecheck() {
	const supDb = new DatabaseSync(':memory:');
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: sharedCheckNow() }
	}));
	const runtime = new TrackerNativeRuntimeService(supDb, {
		node: primary,
		role: 'hub',
		now: sharedCheckNow,
		dispatch: {
			policy: fixturePolicy(sharedCheckNow),
			runner: { start, observe: async () => undefined }
		}
	});
	let merged = false;
	const port = createRecheckPort({
		inspectUpstreamPull: vi.fn(async () =>
			merged ? { state: 'MERGED' as const, mergeCommitOid: mergeSha } : { state: 'OPEN' as const }
		)
	});
	const abort = new AbortController();
	const tick = vi.fn(async () => {});
	let running: Promise<void> | undefined;
	try {
		seedAnc54vChain(runtime.store);
		const readItems = new TrackerItemReadRepository(supDb, sharedCheckNow);
		running = new TrackerSupervisorService(runtime, {
			intervalMs: 5,
			now: sharedCheckNow,
			ticks: { adapter: tick },
			sharedCheckRecheck: port
		}).run(abort.signal);
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(2);
		expect(readItems.get(anc54v).status).toBe('blocked');
		expect(start).not.toHaveBeenCalled();

		markAnc54vUpstreamDone(runtime.store);
		merged = true;

		await expect.poll(() => readItems.get(anc54v).status).toBe('in_progress');
		await expect.poll(() => start.mock.calls.length).toBe(1);
		expect(start.mock.calls[0][0].run.item_id).toBe(anc54v);
		const settled = tick.mock.calls.length + 3;
		await expect.poll(() => tick.mock.calls.length).toBeGreaterThan(settled);
		expect(start).toHaveBeenCalledTimes(1);
	} finally {
		abort.abort();
		await running;
		supDb.close();
	}
}
