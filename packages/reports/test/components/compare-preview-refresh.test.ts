import { afterEach, expect, test, vi } from 'vitest';
import {
	loadComparison,
	projectComparison,
	refreshComparison,
	selectActiveCompareComment,
	watchComparisonRefresh,
	type Sources
} from '../../src/components/projects-sessions/hub-home/comparePreview';

const NOW = '2026-12-20T16:00:00.000Z';
const REV_1 = 'a'.repeat(64);
const REV_2 = 'b'.repeat(64);
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

const initial: Sources = {
	ok: true,
	projectId: 'nudge',
	revision: 'rev-1',
	buildsRevision: 'builds-1',
	environments: [
		{ id: 'staging', version: '2.15.1', health: 'healthy', live: true, asleep: false },
		{ id: 'production', version: '2.15.0', health: 'healthy', live: true, asleep: false }
	],
	builds: [{ version: '2.15.0', commit: 'abc', note: 'Old', builtAt: NOW, openable: true }],
	prototypeVersions: [
		{
			planId: 'nudge',
			planTitle: 'Nudge',
			version: REV_1.slice(0, 7),
			revision: REV_1,
			latest: true
		}
	],
	comments: [{ id: 'c1', status: 'working', comparedWith: 'e:production', version: '2.15.0' }],
	commentReceipts: {
		c1: {
			commentId: 'c1',
			taskId: 'task-123',
			idempotencyKey: 'idem-key-001',
			state: 'working',
			compareVersion: 'e:production'
		}
	}
};

const evidence = {
	kind: 'build',
	ref: 'build-2.15.2',
	verifiedAt: NOW,
	verified: true,
	version: '2.15.2',
	taskId: 'task-123',
	projectId: 'nudge',
	commentId: 'c1',
	revision: 'rev-1'
};

const appsPayload = () => ({
	projectId: 'nudge',
	revision: 'rev-2',
	environmentsInOrder: [
		{
			order: 0,
			environment: 'staging',
			address: 'https://s.test',
			version: '2.15.2',
			health: 'healthy',
			live: true,
			asleep: false,
			secureBrowser: false
		},
		{
			order: 1,
			environment: 'production',
			address: 'https://p.test',
			version: '2.15.0',
			health: 'healthy',
			live: true,
			asleep: false,
			secureBrowser: false
		}
	]
});

const buildsPayload = () => ({
	projectId: 'nudge',
	revision: 'builds-2',
	builds: [
		{
			version: '2.15.2',
			commit: 'def',
			builtAt: NOW,
			note: 'New',
			openable: true,
			environments: ['staging']
		},
		{
			version: '2.15.0',
			commit: 'abc',
			note: 'Old',
			builtAt: NOW,
			openable: true,
			environments: ['production']
		}
	]
});

const protoPayload = () => ({
	project: 'nudge',
	name: 'Nudge',
	latestRevision: REV_2,
	revisions: [
		{ revision: REV_2, importedAt: NOW, latest: true },
		{ revision: REV_1, importedAt: NOW, latest: false }
	]
});

const commentsPayload = (status: 'updated' | 'resolved') => ({
	comments: [
		{
			id: 'c1',
			projectId: 'nudge',
			versionId: 'staging::2.15.0',
			revision: 'rev-1',
			status,
			visible: true,
			updatedVersion: '2.15.2',
			verifiedEvidence: evidence,
			taskReceipt: {
				receiptId: 'rcpt-2',
				taskId: 'task-123',
				idempotencyKey: 'idem-key-001',
				projectId: 'nudge',
				commentId: 'c1',
				revision: 'rev-1',
				state: 'updated',
				replayed: false,
				recordedAt: NOW,
				compareVersion: 'e:production',
				version: '2.15.2',
				evidence
			}
		}
	]
});

const makeRefreshFetcher = (status: 'updated' | 'resolved') => async (url: string) => {
	if (url.endsWith('/apps')) return json(appsPayload());
	if (url.endsWith('/apps/builds')) return json(buildsPayload());
	if (url.includes('history=1')) return json(protoPayload());
	return json(commentsPayload(status));
};

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test('refreshComparison feeds verified progress, new builds and revisions into projectComparison', async () => {
	const updated = await refreshComparison(initial, { fetcher: makeRefreshFetcher('updated') });
	expect(updated.ok).toBe(true);
	if (!updated.ok) return;
	expect(updated.hasActive).toBe(false);
	expect(updated.newBuilds.map((b) => b.version)).toEqual(['2.15.2']);
	expect(updated.newPrototypeVersions.map((p) => p.revision)).toEqual([REV_2]);
	const view = projectComparison(updated.source, 'e:staging', 'e:production', {
		sync: true,
		page: 'Home',
		activeCommentId: 'c1'
	});
	expect(view.commentProgress?.currentStep).toBe(3);
	expect(view.commentProgress?.steps[2]).toMatchObject({
		label: 'Version 2.15.2 is ready',
		state: 'done'
	});
	expect(view.picker.builds.map((b) => b.version)).toEqual(['2.15.2', '2.15.0']);
	expect(view.picker.prototypeVersions[0]?.revision).toBe(REV_2);
	expect(selectActiveCompareComment(updated.source, 'c1')?.readyVersion).toBe('2.15.2');

	const resolved = await refreshComparison(initial, { fetcher: makeRefreshFetcher('resolved') });
	expect(resolved.ok).toBe(true);
	if (!resolved.ok) return;
	const finalView = projectComparison(resolved.source, 'e:staging', 'e:production', {
		sync: true,
		page: 'Home',
		activeCommentId: 'c1'
	});
	expect(finalView.commentProgress?.currentStep).toBe(4);
	expect(finalView.commentProgress?.compareBeforeKey).toBe('b:2.15.0');
	expect(finalView.right.isFresh).toBe(true);
});

test('loadComparison forwards refresh and signal; watchComparisonRefresh settles cleanly', async () => {
	const calls: string[] = [];
	const fetcher = vi.fn(async (url: string) => {
		calls.push(url);
		return makeRefreshFetcher('resolved')(url);
	});
	vi.stubGlobal('fetch', fetcher);
	const loaded = await loadComparison('nudge', 'nudge', undefined, { refresh: true });
	expect(loaded?.comments[0]?.readyVersion).toBe('2.15.2');
	expect(calls.some((u) => u.endsWith('/comments?refresh=1'))).toBe(true);

	const controller = new AbortController();
	controller.abort();
	expect(
		await loadComparison('nudge', 'nudge', undefined, { signal: controller.signal })
	).toBeNull();

	vi.useFakeTimers();
	const onUpdate = vi.fn();
	const onDone = vi.fn();
	watchComparisonRefresh(initial, { intervalMs: 25, maxAttempts: 3, fetcher, onUpdate, onDone });
	await vi.advanceTimersByTimeAsync(50);
	expect(onUpdate).toHaveBeenCalledTimes(1);
	expect(onDone).toHaveBeenCalledWith('settled', { attempts: 1 });
});
