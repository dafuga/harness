import { afterEach, expect, test, vi } from 'vitest';
import { readCompareSources } from '../../src/lib/projects-sessions/hub-home/CompareFactory.adapter';
import {
	hasActiveCompareComments,
	refreshCompareSources,
	watchCompareSources
} from '../../src/lib/projects-sessions/hub-home/CompareFactory.adapter.refresh';
import type { CompareSourcesSuccess } from '../../src/lib/projects-sessions/hub-home/CompareFactory.adapter.types';

const NOW = '2026-12-20T16:00:00.000Z';
const REV_1 = 'a'.repeat(64);
const REV_2 = 'b'.repeat(64);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const makeReceipt = (state = 'working', extra: Record<string, unknown> = {}) => ({
	receiptId: 'r1',
	taskId: 'task-123',
	idempotencyKey: 'idem-key-001',
	projectId: 'proj-1',
	commentId: 'c1',
	revision: 'rev-1',
	state,
	replayed: false,
	recordedAt: NOW,
	compareVersion: 'e:production',
	...extra
});

const evidence = {
	kind: 'build',
	ref: 'build-2.15.2',
	verifiedAt: NOW,
	verified: true,
	version: '2.15.2',
	taskId: 'task-123',
	projectId: 'proj-1',
	commentId: 'c1',
	revision: 'rev-1'
};

const baseArgs = { projectId: 'proj-1', prototypeProjectSlug: 'proj-1' };
const makeEnv = (version: string) => ({
	order: 0,
	environment: 'staging',
	address: 'https://s.test',
	version,
	health: 'healthy',
	live: true,
	asleep: false,
	secureBrowser: false
});
const build = (version: string) => ({
	version,
	commit: 'abc1234',
	builtAt: NOW,
	note: version,
	openable: true,
	environments: []
});
const proto = (revs: string[]) => ({
	project: 'proj-1',
	name: 'Proj 1',
	latestRevision: revs[0],
	revisions: revs.map((revision, i) => ({ revision, importedAt: NOW, latest: i === 0 }))
});

const reply = (url: string, done: boolean) => {
	if (url.endsWith('/apps'))
		return json({
			projectId: 'proj-1',
			revision: 'rev-1',
			environmentsInOrder: [makeEnv(done ? '2.15.2' : '2.15.1')]
		});
	if (url.endsWith('/apps/builds'))
		return json({
			projectId: 'proj-1',
			revision: 'rev-b1',
			builds: (done ? ['2.15.2', '2.15.1'] : ['2.15.1']).map(build)
		});
	if (url.includes('history=1')) return json(proto(done ? [REV_2, REV_1] : [REV_1]));
	const extra = done
		? {
				updatedVersion: '2.15.2',
				verifiedEvidence: evidence,
				taskReceipt: makeReceipt('updated', { version: '2.15.2', evidence })
			}
		: { taskReceipt: makeReceipt('working') };
	return json({
		comments: [
			{
				id: 'c1',
				projectId: 'proj-1',
				versionId: 'staging::2.15.0',
				revision: 'rev-1',
				status: done ? 'updated' : 'working',
				...extra
			}
		]
	});
};

async function loadInitial(): Promise<CompareSourcesSuccess> {
	const res = await readCompareSources({ ...baseArgs, fetcher: async (u) => reply(u, false) });
	if (!res.ok) throw new Error(res.message);
	return res;
}

afterEach(() => vi.useRealTimers());

test('sends refresh=1 with AbortSignal and fails closed on comment refresh error', async () => {
	const calls: Array<{ url: string; signal?: AbortSignal | null }> = [];
	const controller = new AbortController();
	const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
		calls.push({ url, signal: init?.signal });
		return url.includes('/comments?refresh=1')
			? new Response(null, { status: 503 })
			: reply(url, false);
	});
	const res = await readCompareSources({
		projectId: 'proj-1',
		prototypeProjectSlug: 'proj-1',
		refresh: true,
		signal: controller.signal,
		fetcher
	});
	expect(res).toMatchObject({ ok: false, reason: 'UNAVAILABLE', status: 503 });
	expect(
		calls.some((c) => c.url.endsWith('/comments?refresh=1') && c.signal === controller.signal)
	).toBe(true);
	controller.abort();
	expect(
		await readCompareSources({
			projectId: 'proj-1',
			refresh: true,
			signal: controller.signal,
			fetcher
		})
	).toMatchObject({ ok: false, aborted: true });
});

test('diffs newly arrived builds and prototype revisions and stops when settled', async () => {
	const initial = await loadInitial();
	vi.useFakeTimers();
	let doneFlag = false;
	const updates: Array<{ builds: string[]; protos: string[]; hasActive: boolean }> = [];
	const onDone = vi.fn();
	const stop = watchCompareSources(initial, {
		intervalMs: 100,
		maxAttempts: 5,
		fetcher: async (url) => reply(url, doneFlag),
		onUpdate: (u) =>
			updates.push({
				builds: u.newBuilds.map((b) => b.version),
				protos: u.newPrototypeVersions.map((p) => p.revision ?? p.version),
				hasActive: u.hasActive
			}),
		onDone
	});
	await vi.advanceTimersByTimeAsync(100);
	expect(updates).toHaveLength(0);
	doneFlag = true;
	await vi.advanceTimersByTimeAsync(100);
	expect(updates).toEqual([{ builds: ['2.15.2'], protos: [REV_2], hasActive: false }]);
	expect(onDone).toHaveBeenCalledWith('settled', { attempts: 2 });
	stop();
});

test('stops on refused receipts, exhausts bounded attempts, and cancels in flight', async () => {
	const initial = await loadInitial();
	const refused: CompareSourcesSuccess = {
		...initial,
		commentReceipts: {
			c1: { commentId: 'c1', taskId: 'task-123', idempotencyKey: 'idem-key-001', state: 'refused' }
		}
	};
	expect(hasActiveCompareComments(refused)).toBe(false);
	expect(
		await refreshCompareSources(refused, {
			fetcher: async () => new Response(null, { status: 500 })
		})
	).toMatchObject({ ok: false, aborted: false, status: 500 });

	vi.useFakeTimers();
	const onDone = vi.fn();
	watchCompareSources(initial, {
		intervalMs: 50,
		maxAttempts: 2,
		fetcher: async (url) => reply(url, false),
		onUpdate: () => {},
		onDone
	});
	await vi.advanceTimersByTimeAsync(250);
	expect(onDone).toHaveBeenCalledWith('exhausted', { attempts: 2 });

	let aborted = false;
	const cancelDone = vi.fn();
	const stop = watchCompareSources(initial, {
		intervalMs: 50,
		maxAttempts: 5,
		fetcher: (_u, init) =>
			new Promise((_, reject) => {
				init?.signal?.addEventListener('abort', () => {
					aborted = true;
					reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
				});
			}),
		onUpdate: () => {},
		onDone: cancelDone
	});
	await vi.advanceTimersByTimeAsync(50);
	stop();
	expect(aborted).toBe(true);
	expect(cancelDone).toHaveBeenCalledWith('cancelled', { attempts: 1 });
});
