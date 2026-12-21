import { expect, test } from 'vitest';
import { toBuildProgressData } from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory';
import {
	buildContextFromStatus,
	derivePlatformStatuses,
	loadPartCommitSummaries,
	loadProjectCommitBuild,
	mergePartHistory
} from '../../src/lib/projects-sessions/hub-home/projectCommitBuildLoader';
import { fetchPartHistory } from '../../src/lib/projects-sessions/hub-home/PartsHistoryFactory';
import { resolveAppMeta } from '../../src/lib/projects-sessions/hub-home/resolveAppMeta';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

const builtFixture = {
	project: 'harness',
	commit: SHA_A,
	branch: 'main',
	totalParts: 122,
	builtParts: 58,
	connectedParts: 58,
	notConnectedParts: 0,
	percentBuilt: 47,
	matchPercent: 76,
	comparisonStatus: 'compared' as const,
	comparisonNote: null,
	parts: [
		{
			id: 'TasksPage',
			kind: 'page' as const,
			group: 'pages',
			status: 'built-differs' as const,
			connected: true,
			connectionNote: null,
			build: { version: '4.32.0', commit: SHA_A, branch: 'main', pr: null, recordedAt: 'today' },
			matchPercent: 65,
			comparisonStatus: 'compared' as const,
			comparisonNote: null,
			percentBuilt: 61,
			builtParts: 17,
			totalParts: 28,
			stillToBuild: [{ id: 'QuotaFactory', kind: 'factory' as const, status: 'not-built' as const }]
		},
		{
			id: 'ProjectsPage',
			kind: 'page' as const,
			group: 'pages',
			status: 'built-matching' as const,
			connected: true,
			connectionNote: null,
			build: null,
			matchPercent: 95,
			comparisonStatus: 'compared' as const,
			comparisonNote: null,
			percentBuilt: 100,
			builtParts: 4,
			totalParts: 4,
			stillToBuild: []
		}
	]
};

const historyFixture = (part: string, sha: string, pr: number | null = null) => ({
	part,
	files: [`packages/hub/src/built/pages/${part}.svelte`],
	currentCommit: sha,
	state: pr ? ('branch' as const) : ('latest' as const),
	behindMain: pr ? null : 0,
	branch: pr ? 'hub/live-data' : 'main',
	pr,
	commits: [
		{
			sha,
			shortSha: sha.slice(0, 7),
			message: `feat: update ${part}`,
			author: 'Test Author',
			time: '2026-12-20T12:00:00Z',
			branch: pr ? 'hub/live-data' : 'main',
			isMain: !pr,
			pr,
			tests: null
		}
	],
	nearestOnMain: null,
	note: null
});

test('toBuildProgressData uses Harness Hub title without repeating percent', () => {
	const progress = toBuildProgressData(builtFixture);
	expect(progress.title).toBe('Harness Hub');
	expect(progress.percent).toBe(47);
	expect(progress.matchPercent).toBe(76);
});

function mockFetch(handler: (url: string) => Response): typeof fetch {
	return (async (input: RequestInfo | URL) => handler(String(input))) as unknown as typeof fetch;
}

test('loadProjectCommitBuild wires BuildProgress, BuildBadge, history and diff loaders', async () => {
	const send = mockFetch((url) => {
		if (url.includes('/built/harness')) return Response.json(builtFixture);
		if (url.includes('/history/TasksPage'))
			return Response.json(historyFixture('TasksPage', SHA_B, 1612));
		return new Response(null, { status: 404 });
	});

	const { view, context } = await loadProjectCommitBuild('harness', send);
	const tasksBuild = context.parts?.TasksPage?.build;
	expect(view.commit).toBe(SHA_A);
	expect(context.projectProgress?.title).toBe('Harness Hub');
	expect(tasksBuild).toMatchObject({ status: 'built-differs', matchPercent: 65 });

	const history = await context.loadPartHistory?.('TasksPage');
	expect(history?.commits[0]).toMatchObject({ sha: SHA_B, prNumber: 1612 });
});

test('loadPartCommitSummaries skips failing parts and merges loaded commits into context', async () => {
	const send = mockFetch((url) => {
		if (url.includes('/history/TasksPage'))
			return Response.json(historyFixture('TasksPage', SHA_B, 1612));
		return Response.json({ error: 'GIT_UNAVAILABLE' }, { status: 503 });
	});

	let ctx = buildContextFromStatus({
		project: 'harness',
		commit: SHA_A,
		branch: 'main',
		progress: toBuildProgressData(builtFixture),
		parts: [{ partId: 'TasksPage', status: 'built-differs', matchPercent: 65 }],
		connectedParts: 1,
		notConnectedParts: 0
	});
	await loadPartCommitSummaries(['TasksPage', 'ProjectsPage'], {
		send,
		onLoaded: (partId, view) => {
			ctx = mergePartHistory(ctx, partId, view);
		}
	});
	const tasks = ctx.parts?.TasksPage;
	expect(tasks?.commit?.commit.sha).toBe(SHA_B);
	expect(tasks?.commit?.stateInfo.state).toBe('branch');
	expect(tasks?.historyCount).toBe(1);
	expect(ctx.parts?.ProjectsPage?.commit).toBeUndefined();

	const platforms = derivePlatformStatuses(ctx.parts, [
		{ part: { id: 'TasksPage' }, on: ['web', 'ios'] }
	]);
	expect(platforms.web).toMatchObject({
		build: { status: 'built-differs' },
		commit: { commit: { sha: SHA_B } }
	});
	await expect(fetchPartHistory('ProjectsPage', {}, send)).rejects.toThrow();
});

test('resolveAppMeta falls back from ProjectsPage to projectCommit match, latest hydrated part, or bare HEAD commit', () => {
	const baseProgress = toBuildProgressData(builtFixture);
	const commitA = {
		commit: {
			sha: SHA_A,
			message: 'feat: head commit',
			author: 'A',
			time: '2026-12-20T10:00:00Z',
			branch: 'main'
		},
		stateInfo: { state: 'main' as const, branch: 'main' }
	};
	const commitB = {
		commit: {
			sha: SHA_B,
			message: 'feat: newer part commit',
			author: 'B',
			time: '2026-12-21T10:00:00Z',
			branch: 'main'
		},
		stateInfo: { state: 'main' as const, branch: 'main' }
	};
	expect(
		resolveAppMeta({
			projectCommit: SHA_A,
			projectBranch: 'main',
			projectProgress: baseProgress,
			parts: { HubHomePage: { commit: commitA }, HubAgentsPage: { commit: commitB } }
		})?.commit?.commit.sha
	).toBe(SHA_A);
	expect(
		resolveAppMeta({
			projectCommit: 'c'.repeat(40),
			projectBranch: 'main',
			projectProgress: baseProgress,
			parts: { HubHomePage: { commit: commitA }, HubAgentsPage: { commit: commitB } }
		})?.commit?.commit.sha
	).toBe(SHA_B);
	expect(
		resolveAppMeta({
			projectCommit: SHA_A,
			projectBranch: 'main',
			projectProgress: baseProgress,
			parts: {}
		})?.commit
	).toMatchObject({
		commit: { sha: SHA_A, branch: 'main' },
		stateInfo: { state: 'main', branch: 'main' }
	});
});
