import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import CommitBadge from '../../src/components/projects-sessions/hub-home/CommitBadge.svelte';
import HistoryList from '../../src/components/projects-sessions/hub-home/HistoryList.svelte';
import {
	clampPercent,
	formatBuildPillText,
	formatCommitState,
	formatMeasureDelta,
	safeExternalUrl,
	shortSha
} from '../../src/components/projects-sessions/hub-home/commitBuildFormat';
import type { CommitSummary } from '../../src/components/projects-sessions/hub-home/commitBuild.types';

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

describe('commitBuildFormat', () => {
	test('shortens SHAs, clamps percents, and rejects unsafe PR links', () => {
		expect(shortSha('  23e1b99abcdef  ')).toBe('23e1b99');
		expect(clampPercent(142.4)).toBe(100);
		expect(clampPercent(-5)).toBe(0);
		expect(clampPercent(Number.NaN)).toBe(0);
		expect(safeExternalUrl('https://github.example.test/pull/12')).toBe(
			'https://github.example.test/pull/12'
		);
		expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
		expect(safeExternalUrl('https://user:pass@github.example.test/pull/12')).toBeNull();
	});

	test('formats commit states and measure deltas', () => {
		expect(formatCommitState({ state: 'main' })).toEqual({
			label: 'Latest on main',
			compactLabel: 'main',
			tone: 'ok'
		});
		expect(formatCommitState({ state: 'behind', behindCount: 2 })).toEqual({
			label: '2 commits behind main',
			compactLabel: '2 behind',
			tone: 'warn'
		});
		expect(formatCommitState({ state: 'branch', branch: 'feat/demo' })).toEqual({
			label: 'On feat/demo',
			compactLabel: 'branch',
			tone: 'info'
		});
		expect(
			formatMeasureDelta({ label: 'Load time', value: '1.2 s', delta: -0.3, unit: 's' })
		).toEqual({ text: '−0.3 s', tone: 'ok' });
		expect(formatMeasureDelta({ label: 'Size', value: '42 KB', delta: 4, unit: 'KB' })).toEqual({
			text: '+4 KB',
			tone: 'warn'
		});
		expect(formatMeasureDelta({ label: 'Memory', value: '—', delta: null, unit: 'MB' })).toEqual({
			text: 'Not measured',
			tone: 'neutral'
		});
		expect(formatBuildPillText('built-differs', 61, 75)).toBe('Built, differs · 75%');
	});
});

describe('CommitBadge', () => {
	test('renders full latest on main, behind, branch+PR, mini, and compact variants', () => {
		const mainHtml = render(CommitBadge, {
			props: { commit: MAIN_COMMIT, stateInfo: { state: 'main' } }
		}).body;
		expect(mainHtml).toContain('825c339');
		expect(mainHtml).toContain('Latest on main');
		expect(mainHtml).toContain('data-tone="ok"');

		const behindHtml = render(CommitBadge, {
			props: { commit: SAMPLE_COMMIT, stateInfo: { state: 'behind', behindCount: 2 } }
		}).body;
		expect(behindHtml).toContain('2 commits behind main');
		expect(behindHtml).toContain('data-tone="warn"');

		const branchHtml = render(CommitBadge, {
			props: {
				commit: SAMPLE_COMMIT,
				stateInfo: {
					state: 'branch',
					branch: 'hub/task-card-computer',
					prNumber: 1612,
					prUrl: 'https://github.example.test/harness/pull/1612'
				}
			}
		}).body;
		expect(branchHtml).toContain('On hub/task-card-computer');
		expect(branchHtml).toContain('PR #1612');
		expect(branchHtml).toContain('rel="noopener noreferrer"');

		const miniHtml = render(CommitBadge, {
			props: {
				commit: MAIN_COMMIT,
				stateInfo: { state: 'behind', behindCount: 1 },
				variant: 'mini'
			}
		}).body;
		expect(miniHtml).toContain('1 behind');

		const compactHtml = render(CommitBadge, {
			props: { commit: MAIN_COMMIT, stateInfo: { state: 'main' }, variant: 'compact' }
		}).body;
		expect(compactHtml).toContain('cb-dot');
		expect(compactHtml).not.toContain('class="pill"');
		expect(compactHtml).not.toContain('data-state="main"');
	});

	test('strips unsafe PR hrefs', () => {
		const html = render(CommitBadge, {
			props: {
				commit: { ...SAMPLE_COMMIT, prUrl: 'javascript:alert(1)' },
				stateInfo: { state: 'branch', branch: 'fix/x', prNumber: 9, prUrl: 'javascript:alert(1)' }
			}
		}).body;
		expect(html).not.toContain('javascript:');
		expect(html).toContain('PR #9');
	});
});

describe('HistoryList', () => {
	test('renders empty state, rows with badges, and compare-two prompt', () => {
		const emptyHtml = render(HistoryList, { props: { commits: [] } }).body;
		expect(emptyHtml).toContain('No commits recorded yet.');

		const listHtml = render(HistoryList, {
			props: {
				commits: [{ ...SAMPLE_COMMIT, failedTestsCount: 1 }, MAIN_COMMIT],
				onStartCompare: () => {},
				onOpenCommit: () => {}
			}
		}).body;
		expect(listHtml).toContain('2 commits');
		expect(listHtml).toContain('Compare two');
		expect(listHtml).toContain('You are here');
		expect(listHtml).toContain('Newer on main');
		expect(listHtml).toContain('1 test failed');
		expect(listHtml).toContain('PR #1612');

		const pickHtml = render(HistoryList, {
			props: {
				commits: [SAMPLE_COMMIT, MAIN_COMMIT],
				comparing: true,
				selectedShas: [SAMPLE_COMMIT.sha],
				detachedNotice: 'This commit is detached.',
				nearestMainSha: MAIN_COMMIT.sha,
				onOpenNearestMain: () => {},
				onCancelCompare: () => {}
			}
		}).body;
		expect(pickHtml).toContain('Now tap the second commit');
		expect(pickHtml).toContain('Cancel');
		expect(pickHtml).toContain('data-selected="true"');
		expect(pickHtml).toContain('See nearest on main (825c339)');
	});
});
