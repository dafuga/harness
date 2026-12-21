import { expect, test } from 'vitest';
import {
	computeBuildStatus,
	describePartBuildStatus,
	fetchProjectBuiltStatus,
	summarizeProjectBuild
} from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory';
import {
	describeCommitState,
	fetchCommitDetail,
	fetchPartHistory,
	parsePartTappedMessage,
	summarizePartForInspector
} from '../../src/lib/projects-sessions/hub-home/PartsHistoryFactory';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

test('PartsHistoryFactory describes latest, behind, branch+PR and detached commit states', () => {
	expect(
		describeCommitState({
			part: 'DemoPage',
			files: [],
			currentCommit: SHA_A,
			state: 'latest',
			behindMain: 0,
			branch: 'main',
			pr: null,
			commits: [],
			nearestOnMain: null,
			note: null
		})
	).toMatchObject({ kind: 'latest', label: 'Latest on main', tone: 'ok' });

	expect(
		describeCommitState({
			part: 'DemoPage',
			files: [],
			currentCommit: SHA_A,
			state: 'behind',
			behindMain: 2,
			branch: 'main',
			pr: null,
			commits: [],
			nearestOnMain: null,
			note: null
		})
	).toMatchObject({ kind: 'behind', label: '2 commits behind main', tone: 'warn' });

	expect(
		describeCommitState({
			part: 'DemoCard',
			files: [],
			currentCommit: SHA_B,
			state: 'branch',
			behindMain: null,
			branch: 'hub/demo-card',
			pr: 1612,
			commits: [],
			nearestOnMain: null,
			note: null
		})
	).toMatchObject({ kind: 'branch', label: 'On hub/demo-card', tone: 'info', pr: 1612 });
});

test('parsePartTappedMessage ignores messages from wrong source, wrong origin, or malformed payloads', () => {
	const frame = { name: 'preview' } as unknown as MessageEventSource;
	const other = { name: 'other' } as unknown as MessageEventSource;
	const payload = {
		type: 'harness:part-tapped',
		v: 1,
		part: 'TaskCard',
		project: 'Harness',
		from: 'app',
		env: 'staging',
		screen: 'desktop',
		platform: 'web',
		side: 'right'
	};

	expect(
		parsePartTappedMessage(
			{ source: other, origin: 'https://preview.example', data: payload },
			frame,
			'https://preview.example'
		)
	).toBeNull();
	expect(
		parsePartTappedMessage(
			{ source: frame, origin: 'https://evil.example', data: payload },
			frame,
			'https://preview.example'
		)
	).toBeNull();
	expect(
		parsePartTappedMessage(
			{
				source: frame,
				origin: 'https://preview.example',
				data: { ...payload, part: '../etc/passwd' }
			},
			frame,
			'https://preview.example'
		)
	).toBeNull();
	expect(
		parsePartTappedMessage(
			{ source: frame, origin: 'https://preview.example', data: payload },
			frame,
			'https://preview.example'
		)
	).toEqual(payload);
});

test('PartsHistoryFactory fetches validated history/diff and summarizes inspector part honestly', async () => {
	const sampleHistory = {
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
				tests: null
			}
		],
		nearestOnMain: null,
		note: null
	};
	const sampleCommit = {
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
		commits: sampleHistory.commits,
		files: [{ path: 'a.ts', added: 2, deleted: 1, binary: false }],
		totalAdded: 2,
		totalDeleted: 1,
		diff: '+new',
		diffTruncated: false,
		screenshots: {
			status: 'none' as const,
			message: 'No picture was taken for this commit.',
			before: null,
			after: null
		},
		measures: {
			status: 'not-measured' as const,
			message: 'Not measured',
			sizeDeltaBytes: null,
			loadDeltaMs: null,
			before: null,
			after: null
		},
		tests: null
	};
	const send: typeof fetch = async (input) => {
		const url = String(input);
		return Response.json(url.includes('/history/') ? sampleHistory : sampleCommit);
	};
	const history = await fetchPartHistory('DemoPage', {}, send);
	expect(history.part).toBe('DemoPage');
	const detail = await fetchCommitDetail(SHA_A, { part: 'DemoPage' }, send);
	expect(detail.screenshots.message).toBe('No picture was taken for this commit.');
	const summary = summarizePartForInspector({
		id: 'DemoPage',
		title: 'Demo page',
		kind: 'page',
		project: 'Harness',
		history,
		commit: detail,
		openComments: 1
	});
	expect(summary.screenshotNote).toBe('No picture was taken for this commit.');
	expect(summary.measuresNote).toBe('Not measured');
	expect(summary.openComments).toBe(1);
});

test('BuildStatusFactory computes percentages, describes Not compared and Built, not connected', async () => {
	const result = computeBuildStatus('harness', [
		{ id: 'DemoPage', kind: 'page', group: 'pages', built: true, usedBy: ['/demo'] },
		{ id: 'DemoCard', kind: 'component', group: 'demo', built: true, usedBy: ['DemoPage'] },
		{ id: 'LooseCard', kind: 'component', group: 'demo', built: true, usedBy: [] },
		{ id: 'TodoFactory', kind: 'factory', group: 'hub', built: false, usedBy: ['DemoPage'] }
	]);
	const byId = new Map(result.parts.map((p) => [p.id, p]));
	expect(describePartBuildStatus(byId.get('LooseCard')!)).toMatchObject({
		label: 'Built',
		comparisonText: 'Not compared',
		offerCompare: true,
		connectionNote: 'Built, not connected'
	});
	expect(summarizeProjectBuild(result)).toMatchObject({
		percentBuilt: 75,
		builtParts: 3,
		totalParts: 4,
		notConnectedParts: 1,
		comparisonText: 'Not compared',
		offerCompare: true
	});
	const fetched = await fetchProjectBuiltStatus('harness', async () => Response.json(result));
	expect(fetched.project).toBe('harness');
});
