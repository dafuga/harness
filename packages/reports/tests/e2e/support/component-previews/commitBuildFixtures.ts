import type {
	BuildBadgeData,
	BuildProgressData,
	CommitDiffData,
	CommitStateInfo,
	CommitSummary
} from '../../../../src/components/projects-sessions/hub-home/commitBuild.types';

const SAMPLE_BEFORE_SVG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#191919"/><rect x="20" y="20" width="280" height="44" rx="10" fill="#212121" stroke="#31312e"/><rect x="34" y="34" width="120" height="14" rx="4" fill="#65645e"/><rect x="20" y="78" width="280" height="82" rx="10" fill="#212121" stroke="#31312e"/><rect x="34" y="94" width="180" height="12" rx="4" fill="#45443f"/><rect x="34" y="118" width="90" height="24" rx="12" fill="#30302e"/></svg>'
	);

const SAMPLE_AFTER_SVG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#191919"/><rect x="20" y="20" width="280" height="44" rx="10" fill="#212121" stroke="#31312e"/><rect x="34" y="34" width="120" height="14" rx="4" fill="#f5f4f1"/><rect x="20" y="78" width="280" height="82" rx="10" fill="#212121" stroke="#31312e"/><rect x="34" y="94" width="180" height="12" rx="4" fill="#cfcdc7"/><rect x="34" y="118" width="96" height="24" rx="12" fill="#f3c33b"/></svg>'
	);

export const catalogCommits: readonly CommitSummary[] = [
	{
		sha: '23e1b99a1b2c3d',
		message: 'Visible focus ring on every button',
		why: 'Keyboard users can see which button is selected.',
		author: 'Example Reviewer',
		model: 'Catalog Fixture',
		time: 'today 08:40',
		branch: 'hub/focus-ring',
		prNumber: 1612,
		prUrl: 'https://github.example.test/harness/pull/1612',
		isCurrent: true,
		failedTestsCount: 1
	},
	{
		sha: '825c339d4e5f6a',
		message: 'Show the shared empty message',
		author: 'Build Runner',
		time: 'yesterday 18:02',
		branch: 'main',
		isNewerOnMain: true
	},
	{
		sha: '4441ebf7c8d9e0',
		message: 'Readable grey text in light mode',
		author: 'Example Author',
		time: 'Fri 18 Dec 16:40',
		branch: 'main',
		isNewerOnMain: true
	},
	{
		sha: '60973f61234567',
		message: 'First version of Task card',
		author: 'Example Author',
		time: 'Thu 17 Dec 11:20',
		branch: 'main'
	}
];

export const catalogCommitStates: readonly {
	readonly label: string;
	readonly commit: CommitSummary;
	readonly stateInfo: CommitStateInfo;
	readonly variant?: 'full' | 'mini' | 'compact';
}[] = [
	{ label: 'Latest on main', commit: catalogCommits[1], stateInfo: { state: 'main' } },
	{
		label: 'Behind main',
		commit: catalogCommits[3],
		stateInfo: { state: 'behind', behindCount: 2 }
	},
	{
		label: 'Branch with PR',
		commit: catalogCommits[0],
		stateInfo: {
			state: 'branch',
			branch: 'hub/focus-ring',
			prNumber: 1612,
			prUrl: 'https://github.example.test/harness/pull/1612'
		}
	},
	{
		label: 'Detached',
		commit: catalogCommits[2],
		stateInfo: { state: 'detached', nearestMainSha: catalogCommits[1].sha }
	},
	{ label: 'Mini main', commit: catalogCommits[1], stateInfo: { state: 'main' }, variant: 'mini' },
	{
		label: 'Mini behind',
		commit: catalogCommits[3],
		stateInfo: { state: 'behind', behindCount: 1 },
		variant: 'mini'
	},
	{
		label: 'Compact',
		commit: catalogCommits[0],
		stateInfo: { state: 'branch', branch: 'hub/focus-ring' },
		variant: 'compact'
	}
];

export const catalogDiffSingle: CommitDiffData = {
	mode: 'single',
	partName: 'Task card',
	commit: catalogCommits[0],
	files: [
		{
			path: 'packages/hub/src/components/TaskCard.svelte',
			added: 2,
			removed: 1,
			lines: [
				{ kind: 'context', text: ' button:focus-visible {' },
				{ kind: 'del', text: '-  outline: none;' },
				{ kind: 'add', text: '+  outline: 2px solid var(--hx-color-primary);' },
				{ kind: 'add', text: '+  outline-offset: 2px;' },
				{ kind: 'context', text: ' }' }
			]
		}
	],
	pictureStatus: 'available',
	pictures: {
		before: { src: SAMPLE_BEFORE_SVG, sha: '825c339', alt: 'Before picture fixture' },
		after: {
			src: SAMPLE_AFTER_SVG,
			sha: '23e1b99',
			alt: 'After picture fixture',
			highlight: { leftPct: 10, topPct: 62, widthPct: 34, heightPct: 20 }
		},
		note: 'Example fixture pictures showing the changed area.'
	},
	tests: [
		{ name: 'TaskCard matches its picture', passed: true },
		{ name: 'TaskCard works with the keyboard', passed: true },
		{ name: 'TaskCard in dark and light', passed: false, detail: 'Pending contrast adjustment' }
	],
	testRunnerLabel: 'Run by TestFactory on 23e1b99.',
	measures: [
		{ label: 'Size', value: '42 KB', delta: -1.5, unit: 'KB' },
		{ label: 'Load time, web', value: '0.8 s', delta: -0.2, unit: 's' },
		{ label: 'Load time, iPhone', value: '1.1 s', delta: 0.3, unit: 's' },
		{ label: 'Peak memory', value: '—', delta: null, unit: 'MB' }
	],
	previousSha: catalogCommits[1].sha
};

export const catalogDiffRange: CommitDiffData = {
	mode: 'range',
	partName: 'Task card',
	commit: catalogCommits[0],
	fromCommit: catalogCommits[2],
	commitsInRange: [catalogCommits[0], catalogCommits[1]],
	files: [
		{ path: 'packages/hub/src/components/TaskCard.svelte', added: 5, removed: 2 },
		{ path: 'packages/hub/src/components/TaskCard.test.ts', added: 14, removed: 0 }
	],
	pictureStatus: 'first-version',
	tests: [],
	measures: []
};

export const catalogBuildBadges: readonly BuildBadgeData[] = [
	{
		partId: 'HomePage',
		status: 'built-differs',
		location: { kind: 'build', version: '4.31.2', sha: '07c9a3d', builtAt: 'Fri 18 Dec' },
		visual: true,
		matchPercent: 75,
		comparedLabel: 'compared today 08:40',
		builtPercent: 61,
		builtCount: 17,
		totalCount: 28,
		canCompare: true,
		missingParts: [
			{ id: 'NumberTile', label: 'Number tile', status: 'building' },
			{ id: 'TaskCard', label: 'Task card', status: 'building' },
			{ id: 'WayfinderMap', label: 'Wayfinder map', status: 'not-built' },
			{ id: 'TasksServerFactory', label: 'Tasks', kindLabel: 'server factory', status: 'not-built' }
		]
	},
	{
		partId: 'StatusLabel',
		status: 'built-match',
		location: { kind: 'build', version: '4.32.0', sha: 'b86e1f5', builtAt: 'today 08:40' },
		visual: true,
		matchPercent: 98,
		comparedLabel: 'compared today 08:40',
		canCompare: true,
		missingParts: []
	},
	{
		partId: 'CommitBadge',
		status: 'building',
		location: { kind: 'branch', branch: 'hub/parts-history', prNumber: 1631, sha: '23e1b99' },
		visual: true,
		matchPercent: 62,
		comparedLabel: 'on the branch preview'
	},
	{ partId: 'LegacyPane', status: 'not-compared', connected: false, visual: true },
	{ partId: 'WayfinderMap', status: 'not-built', location: { kind: 'none' }, visual: true }
];

export const catalogBuildProgressCard: BuildProgressData = {
	title: 'Harness Hub',
	percent: 48,
	builtCount: 58,
	totalCount: 122,
	matchPercent: 76
};

export const catalogBuildProgressInline: BuildProgressData = {
	title: 'Parts built',
	percent: 61,
	builtCount: 17,
	totalCount: 28
};
