import { fixturePolicy } from './trackerDispatcherFixture';
import type { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { expect, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerSpokeRequest } from '../../src/services/projects-sessions/TrackerSpokeSyncService.types';
export const node = 'daniel-primary-mbp';
export const secret = 'synthetic-offline-phase-five-key';
const db_id = 'test-authority';

export function authority(now: () => number) {
	const auth = new TrackerSyncAuthService(secret);
	const rows = new Map<string, { owner: string; generation: number; expiresAt: number }>();
	const disabled = new Set<string>();
	const state = { max: 0, online: true, loseReply: false };
	const receipts = new Map<string, string>();
	function record(input: {
		job: string;
		owner: string;
		generation: number;
		operation: string;
		result?: string;
	}) {
		const row = rows.get(input.job) ?? { owner: '', generation: 0, expiresAt: 0 };
		const key = JSON.stringify([input.job, input.operation]);
		const valid =
			row.owner === input.owner && row.generation === input.generation && row.expiresAt > now();
		if (!valid) return { ...row, allowed: false };
		const previous = receipts.get(key);
		const value = input.result ?? input.owner;
		if (previous === undefined) receipts.set(key, value);
		return { ...row, allowed: previous === undefined, result: previous ?? value };
	}
	const transport = vi.fn(async (request: TrackerSpokeRequest) => {
		if (!state.online) throw new Error('MOCK partition');
		expect(auth.verify(request, request.headers.authorization, now())).toBe(true);
		if (request.pathAndQuery === '/sync/starts/poll') return { active: false, requests: [] };
		expect(request.pathAndQuery).toBe('/sync/job-fence');
		const input = JSON.parse(request.body!);
		const reply = input.action === 'record' ? record(input) : decide(input);
		if (state.loseReply) throw new Error('MOCK lost acknowledgement');
		return reply;
	});
	function decide(input: Record<string, string | number> & { job: string; owner: string }) {
		const { job, owner, action, generation } = input;
		const row = rows.get(job) ?? { owner: '', generation: 0, expiresAt: 0 };
		const allowed =
			!disabled.has(job) &&
			input.db_id === db_id &&
			input.cursor === state.max &&
			generation === row.generation &&
			(action === 'acquire'
				? row.expiresAt <= now()
				: action === 'renew' && row.owner === owner && row.expiresAt > now());
		if (allowed) {
			row.owner = owner;
			row.generation += Number(action === 'acquire');
			row.expiresAt = now() + 30000;
			rows.set(job, row);
		}

		return { allowed, ...row };
	}
	return { state, disabled, link: { secret, nodeScoped: true, transport, now } };
}

export async function synced(now: () => number) {
	const db = new DatabaseSync(':memory:');
	const abort = new AbortController();
	let first = true;
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'spoke',
		now,
		links: [
			{
				secret,
				nodeScoped: true,
				async transport(request, signal) {
					if (request.method === 'POST') return { ok: true, db_id };
					if (!first) {
						await once(signal, 'abort');
						throw signal.reason;
					}
					first = false;
					return { db_id, hub: 'fixture-hub', ops: [], max: 0, last: 0 };
				}
			}
		]
	});
	const running = runtime.runLinks(abort.signal);
	await expect.poll(() => runtime.spokeStatus()).toMatchObject({ connected: true });
	return {
		runtime,
		signal: abort.signal,
		async close() {
			abort.abort();
			await running;
			db.close();
		}
	};
}

export async function raceJobs(
	hub: ReturnType<typeof authority>,
	data: Awaited<ReturnType<typeof synced>>
) {
	// Two spoke pushes land after supervisor renewal but before child renewals.
	const send = hub.link.transport.getMockImplementation()!;
	hub.link.transport.mockImplementationOnce(async (request) => {
		const reply = await send(request);
		hub.state.max = 2;
		setTimeout(() => data.runtime.store.writeMeta({ pull_cursor: '2' }), 20);
		return reply;
	});
	await expect.poll(() => hub.state.max, { timeout: 12000 }).toBe(2);
	await expect
		.poll(() => hub.link.transport.mock.calls.some(([r]) => JSON.parse(r.body!).cursor === 2))
		.toBe(true);
}

export function scheduledJobs(
	configured: TrackerNativeRuntimeOptions['jobs'],
	now: () => number
): TrackerNativeRuntimeOptions['jobs'] {
	if (!configured) throw new Error('Missing jobs factory');
	return (owns) => ({
		...configured(owns),
		dispatch: {
			policy: fixturePolicy(now),
			runner: { start: async () => undefined, observe: async () => undefined }
		}
	});
}

export function slowRenewal(hub: ReturnType<typeof authority>) {
	const send = hub.link.transport.getMockImplementation()!;
	hub.link.transport.mockImplementationOnce(async (request) => {
		await send(request);
		throw new DOMException('lost renewal reply', 'TimeoutError');
	});
	hub.link.transport.mockImplementationOnce(async (request) => {
		if (request.timeoutMs < 5000) throw new DOMException('slow reply', 'TimeoutError');
		return send(request);
	});
}

export function synthetic402Policy(now: () => number) {
	return fixturePolicy(now, {
		node,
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

export async function failRunAfterSession(
	dispatcher: TrackerDispatcherService,
	start: Extract<Awaited<ReturnType<TrackerDispatcherService['claim']>>, { status: 'start' }>,
	reason: string,
	startedAt: number
) {
	const started = await dispatcher.record(start.run.item_id, start.run, {
		type: 'session',
		session: { key: start.key, id: `sess-${start.run.id}`, state: 'live', startedAt }
	});
	if (started.status !== 'recorded') throw new Error('expected recorded session');
	return dispatcher.record(start.run.item_id, started.run, {
		type: 'monitor',
		session: 'exited',
		exitCode: 1,
		diagnostic: reason
	});
}
