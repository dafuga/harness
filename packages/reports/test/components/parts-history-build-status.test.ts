import { expect, test } from 'vitest';
import {
	computeBuildStatus,
	fetchProjectBuiltStatus,
	toBuildBadgeData
} from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory';
import * as PartsHistory from '../../src/lib/projects-sessions/hub-home/PartsHistoryFactory';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

const SAMPLE_HISTORY = {
	part: 'DemoPage',
	files: ['packages/hub/src/built/pages/DemoPage.svelte'],
	currentCommit: SHA_A,
	state: 'latest' as const,
	behindMain: 0,
	branch: 'main',
	pr: null,
	commits: [
		{
			sha: SHA_A,
			shortSha: 'aaaaaaa',
			message: 'feat: demo',
			author: 'Author',
			time: '2026-12-20T10:00:00Z',
			branch: 'main',
			isMain: true,
			pr: 12,
			tests: { total: 2, passed: 1, failed: 1, status: 'failed' as const, source: 'git-notes' }
		}
	],
	nearestOnMain: null,
	note: null
};

const SAMPLE_COMMIT = {
	sha: SHA_A,
	shortSha: 'aaaaaaa',
	range: false,
	from: null,
	to: SHA_A,
	part: 'DemoPage',
	onBranch: true,
	nearestOnMain: null,
	note: null,
	message: 'feat: demo',
	author: 'Author',
	time: '2026-12-20T10:00:00Z',
	branch: 'main',
	isMain: true,
	pr: 12,
	commits: SAMPLE_HISTORY.commits,
	files: [{ path: 'a.ts', added: 2, deleted: 1, binary: false }],
	totalAdded: 2,
	totalDeleted: 1,
	diff: 'diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-old\n+new\n',
	diffTruncated: false,
	screenshots: {
		status: 'none' as const,
		message: 'No picture was taken for this commit.',
		before: null,
		after: null
	},
	measures: {
		status: 'measured' as const,
		message: null,
		sizeDeltaBytes: 2048,
		loadDeltaMs: -50,
		before: null,
		after: {
			commit: SHA_A,
			recordedAt: '2026-12-20T10:00:00Z',
			transferBytes: 10240,
			bundleBytes: 10240,
			loadMs: 300,
			renderMs: null,
			lcpMs: null
		}
	},
	tests: { total: 2, passed: 1, failed: 1, status: 'failed' as const, source: 'git-notes' }
};

test('PartsHistoryFactory outputs commitBuild CommitStateInfo types and drops parsePartTappedMessage', () => {
	expect('parsePartTappedMessage' in PartsHistory).toBe(false);
	expect(PartsHistory.toCommitStateInfo(SAMPLE_HISTORY)).toMatchObject({
		state: 'main',
		branch: 'main',
		prNumber: null
	});
	expect(
		PartsHistory.toCommitStateInfo({ ...SAMPLE_HISTORY, state: 'behind', behindMain: 2 })
	).toMatchObject({ state: 'behind', behindCount: 2, branch: 'main' });
	expect(
		PartsHistory.toCommitStateInfo({
			...SAMPLE_HISTORY,
			currentCommit: SHA_B,
			state: 'branch',
			behindMain: null,
			branch: 'hub/demo-card',
			pr: 1612
		})
	).toMatchObject({ state: 'branch', branch: 'hub/demo-card', prNumber: 1612 });
});

test('PartsHistoryFactory maps diff lines, removed count, picture status and measure rows', async () => {
	const send = (async (input: RequestInfo | URL) =>
		Response.json(
			String(input).includes('/history/') ? SAMPLE_HISTORY : SAMPLE_COMMIT
		)) as unknown as typeof fetch;
	const view = await PartsHistory.fetchPartHistory('DemoPage', {}, send);
	expect(view.stateInfo.state).toBe('main');
	expect(view.history.commits[0].failedTestsCount).toBe(1);
	const diff = await PartsHistory.fetchCommitDetail(SHA_A, { part: 'DemoPage' }, send);
	expect(diff.files[0]).toMatchObject({ path: 'a.ts', added: 2, removed: 1 });
	expect(diff.files[0].lines).toEqual([
		{ kind: 'hunk', text: '@@ -1 +1 @@' },
		{ kind: 'del', text: '-old' },
		{ kind: 'add', text: '+new' }
	]);
	expect(diff.pictureStatus).toBe('missing');
	expect(diff.measures).toEqual([
		{ label: 'Page size', value: '10 KB', delta: 2, unit: 'KB' },
		{ label: 'Load time', value: '300 ms', delta: -50, unit: 'ms' }
	]);
});

test('PartsHistoryFactory surfaces clear message when hosted Hub has no git', async () => {
	const send = (async () =>
		Response.json(
			{ error: 'GIT_UNAVAILABLE', message: 'History is only on a computer with the code' },
			{ status: 503 }
		)) as unknown as typeof fetch;
	await expect(PartsHistory.fetchPartHistory('DemoPage', {}, send)).rejects.toThrow(
		'History is only on a computer with the code'
	);
});

test('BuildStatusFactory outputs BuildBadgeData and BuildProgressData shapes directly', async () => {
	const view = computeBuildStatus('harness', [
		{ id: 'DemoPage', kind: 'page', group: 'pages', built: true, usedBy: ['/demo'] },
		{
			id: 'DemoCard',
			kind: 'component',
			group: 'demo',
			built: true,
			usedBy: ['DemoPage'],
			matchPercent: 95
		},
		{ id: 'LooseCard', kind: 'component', group: 'demo', built: true, usedBy: [] },
		{ id: 'TodoFactory', kind: 'factory', group: 'hub', built: false, usedBy: ['DemoPage'] }
	]);
	const byId = new Map(view.parts.map((p) => [p.partId, p]));
	expect(byId.get('DemoCard')).toMatchObject({ status: 'built-match', matchPercent: 95 });
	expect(byId.get('LooseCard')).toMatchObject({
		status: 'not-compared',
		connected: false,
		canCompare: true
	});
	expect(byId.get('DemoPage')).toMatchObject({ builtPercent: 50, builtCount: 1, totalCount: 2 });
	expect(byId.get('DemoPage')?.missingParts?.map((m) => m.id)).toEqual(['TodoFactory']);
	expect(view.progress).toMatchObject({ percent: 75, builtCount: 3, totalCount: 4 });
	const raw = {
		project: 'harness',
		commit: SHA_A,
		branch: 'main',
		totalParts: 1,
		builtParts: 1,
		connectedParts: 1,
		notConnectedParts: 0,
		percentBuilt: 100,
		matchPercent: null,
		comparisonStatus: 'not-compared' as const,
		comparisonNote: 'Not compared',
		parts: []
	};
	const send = (async () => Response.json(raw)) as unknown as typeof fetch;
	const fetched = await fetchProjectBuiltStatus('harness', send);
	expect(fetched.progress.percent).toBe(100);
});

test('toBuildBadgeData preserves built-differs status from server payload', () => {
	expect(
		toBuildBadgeData({
			id: 'DiffCard',
			kind: 'component',
			group: 'demo',
			status: 'built-differs',
			connected: true,
			connectionNote: null,
			build: null,
			matchPercent: 70,
			comparisonStatus: 'compared',
			comparisonNote: null,
			percentBuilt: null,
			builtParts: null,
			totalParts: null,
			stillToBuild: []
		}).status
	).toBe('built-differs');
});
