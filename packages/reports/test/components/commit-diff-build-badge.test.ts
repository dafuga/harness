import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import BuildBadge from '../../src/components/projects-sessions/hub-home/BuildBadge.svelte';
import BuildProgress from '../../src/components/projects-sessions/hub-home/BuildProgress.svelte';
import CommitDiffView from '../../src/components/projects-sessions/hub-home/CommitDiffView.svelte';
import type {
	BuildBadgeData,
	CommitDiffData,
	CommitSummary
} from '../../src/components/projects-sessions/hub-home/commitBuild.types';

const SAMPLE_COMMIT: CommitSummary = {
	sha: '23e1b99a1234567890',
	message: 'Visible focus ring on every button',
	why: 'Keyboard users can see which button is selected.',
	author: 'Example Author',
	model: 'Review Model',
	time: 'today 08:40',
	branch: 'hub/task-card-computer',
	prNumber: 1612,
	prUrl: 'https://github.example.test/harness/pull/1612',
	isCurrent: true
};

const MAIN_COMMIT: CommitSummary = {
	sha: '825c339f9876543210',
	message: 'Show the shared empty message',
	author: 'Build Bot',
	time: 'yesterday 18:02',
	branch: 'main',
	isNewerOnMain: true
};

const SINGLE_DIFF: CommitDiffData = {
	mode: 'single',
	partName: 'Task card',
	commit: SAMPLE_COMMIT,
	files: [
		{
			path: 'packages/hub/src/components/TaskCard.svelte',
			added: 2,
			removed: 1,
			lines: [
				{ kind: 'context', text: ' button:focus-visible {' },
				{ kind: 'del', text: '-  outline: none;' },
				{ kind: 'add', text: '+  outline: 2px solid var(--hx-color-primary);' }
			]
		}
	],
	pictureStatus: 'available',
	pictures: {
		before: { src: '/before.png', sha: '825c339', alt: 'Before image' },
		after: {
			src: '/after.png',
			sha: '23e1b99',
			alt: 'After image',
			highlight: { leftPct: 20, topPct: 30 }
		}
	},
	tests: [
		{ name: 'Focus ring visible', passed: true },
		{ name: 'Contrast check', passed: false, detail: 'Pending fix' }
	],
	testRunnerLabel: 'Run by TestFactory on 23e1b99.',
	measures: [
		{ label: 'Size', value: '42 KB', delta: -1.5, unit: 'KB' },
		{ label: 'Load time', value: '1.1 s', delta: null, unit: 's' }
	],
	previousSha: MAIN_COMMIT.sha
};

const DIFFERS_BADGE: BuildBadgeData = {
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
		{
			id: 'WayfinderMap',
			label: 'Wayfinder map',
			kindLabel: 'server factory',
			status: 'not-built'
		}
	]
};

describe('CommitDiffView', () => {
	test('renders single diff, pictures, tests, and deltas', () => {
		const html = render(CommitDiffView, {
			props: { data: SINGLE_DIFF, onComparePrevious: () => {}, onBackToHistory: () => {} }
		}).body;
		expect(html).toContain('1 file changed');
		expect(html).toContain('+2');
		expect(html).toContain('−1');
		expect(html).toContain('cd-line-add');
		expect(html).toContain('cd-line-del');
		expect(html).toContain('Before · 825c339');
		expect(html).toContain('After · 23e1b99');
		expect(html).toContain('1 of 2 passed');
		expect(html).toContain('−1.5 KB');
		expect(html).toContain('Not measured');
		expect(html).toContain('Compare with previous');
		expect(html).toContain('History');
	});

	test('renders range mode, detached state, and first-version picture message', () => {
		const rangeHtml = render(CommitDiffView, {
			props: {
				data: {
					mode: 'range',
					partName: 'Home page',
					commit: SAMPLE_COMMIT,
					fromCommit: MAIN_COMMIT,
					commitsInRange: [SAMPLE_COMMIT, MAIN_COMMIT],
					files: [{ path: 'src/Home.svelte', added: 5, removed: 2 }],
					pictureStatus: 'first-version'
				}
			}
		}).body;
		expect(rangeHtml).toContain('From 825c339 to 23e1b99');
		expect(rangeHtml).toContain('Commits in between');
		expect(rangeHtml).toContain('This is the first version, so there is no picture before it.');

		const detachedHtml = render(CommitDiffView, {
			props: {
				data: {
					mode: 'single',
					partName: 'Task card',
					commit: SAMPLE_COMMIT,
					files: [],
					detached: true,
					nearestMainSha: MAIN_COMMIT.sha
				},
				onOpenNearestMain: () => {}
			}
		}).body;
		expect(detachedHtml).toContain('This commit is no longer on any branch.');
		expect(detachedHtml).toContain('Open nearest on main (825c339)');
	});
});

describe('BuildBadge and BuildProgress', () => {
	test('renders built-differs card, not-compared, and pill variant', () => {
		const differsHtml = render(BuildBadge, {
			props: { data: DIFFERS_BADGE, onOpenCompare: () => {}, onOpenPart: () => {} }
		}).body;
		expect(differsHtml).toContain('Built, differs');
		expect(differsHtml).toContain('61% built');
		expect(differsHtml).toContain('17 of 28 parts built and connected');
		expect(differsHtml).toContain('Build 4.31.2');
		expect(differsHtml).toContain('75% match');
		expect(differsHtml).toContain('Compare side by side');
		expect(differsHtml).toContain('server factory, not built');

		const uncomparedHtml = render(BuildBadge, {
			props: {
				data: { partId: 'UnusedUtil', status: 'not-compared', connected: false, visual: true },
				onOpenCompare: () => {}
			}
		}).body;
		expect(uncomparedHtml).toContain('Built, not connected');
		expect(uncomparedHtml).toContain('Not compared');
		const pillHtml = render(BuildBadge, {
			props: {
				variant: 'pill',
				data: { partId: 'TasksPage', status: 'built-differs', matchPercent: 65 }
			}
		}).body;
		expect(pillHtml).toContain('Built, differs · 65%');
	});

	test('renders BuildProgress card variant', () => {
		const cardHtml = render(BuildProgress, {
			props: {
				data: {
					title: 'Harness Hub',
					percent: 48,
					builtCount: 58,
					totalCount: 122,
					matchPercent: 76
				}
			}
		}).body;
		expect(cardHtml).toContain('Harness Hub: 48% built');
		expect(cardHtml).toContain('Looks 76% like the prototype');
		expect(cardHtml).toContain('aria-valuenow="48"');
	});
});

test('renders per-round design match % and elapsed time in BuildBadge', () => {
	const html = render(BuildBadge, {
		props: {
			data: {
				...DIFFERS_BADGE,
				partId: 'PlansPage',
				status: 'built-match',
				matchPercent: 98,
				designMatch: {
					model: 'gemini-4-neon',
					targetPercent: 98,
					maxRounds: 5,
					status: 'matched',
					finalMatchPercent: 98.4,
					totalElapsedMs: 4200,
					rounds: [
						{ round: 1, matchPercent: 74.0, elapsedMs: 1400, targetPercent: 98, targetMet: false },
						{ round: 2, matchPercent: 98.4, elapsedMs: 2800, targetPercent: 98, targetMet: true }
					]
				}
			}
		}
	}).body;
	expect(html).toContain('Target 98% · 2/5 rounds · 4.2s · gemini-4-neon');
	expect(html).toContain('R1 74.0% (1.4s)');
	expect(html).toContain('R2 98.4% (2.8s)');
});
