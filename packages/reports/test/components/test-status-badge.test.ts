import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import TestStatusBadge from '../../src/components/projects-sessions/hub-home/TestStatusBadge.svelte';
import {
	formatMatchTone,
	formatTestLine,
	formatTestPillText,
	formatTestStatus,
	formatTestWhat
} from '../../src/components/projects-sessions/hub-home/testRunFormat';
import type { TestStatusData } from '../../src/components/projects-sessions/hub-home/testRun.types';

const FAILING_VISUAL: TestStatusData = {
	status: 'failing',
	visual: true,
	currentSha: '23e1b99a1234567890abcdef1234567890ab',
	currentMessage: 'Visible focus ring on every button',
	runId: 4653,
	runAt: 'today 07:31',
	runDuration: '2 min 13 s',
	passed: 2,
	total: 3,
	failingNames: ['TaskCard in dark and light'],
	matchPercent: 76,
	previousPassingSha: '825c339f9876543210'
};

const TESTED_UNIT: TestStatusData = {
	status: 'tested',
	visual: false,
	currentSha: '23e1b99a1234567890abcdef1234567890ab',
	currentMessage: 'Visible focus ring on every button',
	runId: 4653,
	runAt: 'today 07:31',
	passed: 3,
	total: 3
};

const STALE: TestStatusData = {
	status: 'not-tested',
	visual: true,
	currentSha: '23e1b99a1234567890abcdef1234567890ab',
	lastTestedSha: '825c339',
	behindCount: 2,
	matchPercent: 93
};

const TESTING: TestStatusData = {
	status: 'testing',
	visual: false,
	currentSha: '23e1b99a1234567890abcdef1234567890ab',
	runId: 4654,
	runAt: 'started 3 min ago'
};

describe('testRunFormat', () => {
	test('maps statuses to prototype words and tones', () => {
		expect(formatTestStatus('tested')).toEqual({
			label: 'Tested on this version',
			tone: 'ok',
			word: 'ok'
		});
		expect(formatTestStatus('failing')).toEqual({
			label: 'Tested, failing',
			tone: 'error',
			word: 'fail'
		});
		expect(formatTestStatus('not-tested').label).toBe('Not tested on this version');
		expect(formatTestStatus('testing').label).toBe('Testing now');
	});

	test('formats pill text, lines, and what-was-tested copy', () => {
		expect(formatTestPillText(FAILING_VISUAL)).toBe('1 test failing');
		expect(formatTestPillText(TESTED_UNIT)).toBe('Tested');
		expect(formatTestLine(FAILING_VISUAL)).toBe('1 test failing · today 07:31');
		expect(formatTestLine(TESTED_UNIT)).toBe('Passed · today 07:31');
		expect(formatTestLine(TESTING)).toBe('Run #4654 · started 3 min ago');
		expect(formatTestLine(STALE)).toBe('Last tested on 825c339, 2 commits behind');
		expect(formatTestWhat(FAILING_VISUAL)).toBe('Screenshot vs prototype 76% match');
		expect(formatTestWhat(TESTED_UNIT)).toBe('3 of 3 unit tests passed');
		expect(formatTestWhat(TESTING)).toBe('Unit tests running');
		expect(formatMatchTone(93)).toBe('ok');
		expect(formatMatchTone(85)).toBe('warn');
		expect(formatMatchTone(76)).toBe('error');
	});
});

describe('TestStatusBadge card', () => {
	test('renders the prototype Tests box for a failing visual part', () => {
		const html = render(TestStatusBadge, {
			props: { data: FAILING_VISUAL, onOpenRuns: () => {}, onSeeChanges: () => {} }
		}).body;
		expect(html).toContain('data-part="TestStatusBadge"');
		expect(html).toContain('>Tests<');
		expect(html).toContain('Tested, failing');
		expect(html).toContain('23e1b99');
		expect(html).toContain('Visible focus ring on every button');
		expect(html).toContain('#4653');
		expect(html).toContain('today 07:31');
		expect(html).toContain('took 2 min 13 s');
		expect(html).toContain('Screenshot test');
		expect(html).toContain('76% like the prototype');
		expect(html).toContain('Other tests');
		expect(html).toContain('2 of 3 passed');
		expect(html).toContain('TaskCard in dark and light');
		expect(html).toContain('See what changed since it last passed');
	});

	test('renders stale state with last tested commit and Run tests now', () => {
		const html = render(TestStatusBadge, {
			props: { data: STALE, onRunTests: () => {} }
		}).body;
		expect(html).toContain('Not tested on this version');
		expect(html).toContain('Last tested');
		expect(html).toContain('825c339');
		expect(html).toContain('Run tests now');
		expect(html).toContain('Passed on 825c339');
	});

	test('renders testing state without a duration', () => {
		const html = render(TestStatusBadge, { props: { data: TESTING } }).body;
		expect(html).toContain('Testing now');
		expect(html).toContain('Unit tests');
		expect(html).toContain('Running');
		expect(html).not.toContain('took');
	});

	test('renders empty, loading, and error states', () => {
		const empty = render(TestStatusBadge, { props: { data: null } }).body;
		expect(empty).toContain('No test runs recorded yet.');
		expect(empty).toContain('data-kind="empty"');

		const loading = render(TestStatusBadge, { props: { data: null, loading: true } }).body;
		expect(loading).toContain('Loading tests…');
		expect(loading).toContain('data-kind="loading"');

		const error = render(TestStatusBadge, {
			props: { data: null, error: 'Tests unavailable right now.', onRetry: () => {} }
		}).body;
		expect(error).toContain('Tests unavailable right now.');
		expect(error).toContain('data-kind="error"');
		expect(error).toContain('Try again');
	});
});

describe('TestStatusBadge badge, pill, and mini variants', () => {
	test('badge variant shows word, line, what-tested, SHA, and run link', () => {
		const html = render(TestStatusBadge, {
			props: { data: FAILING_VISUAL, variant: 'badge', onOpenRuns: () => {} }
		}).body;
		expect(html).toContain('data-variant="badge"');
		expect(html).toContain('Tested, failing');
		expect(html).toContain('1 test failing · today 07:31');
		expect(html).toContain('Screenshot vs prototype 76% match');
		expect(html).toContain('Run #4653');
	});

	test('badge variant links changes since the last tested commit when stale', () => {
		const html = render(TestStatusBadge, {
			props: { data: STALE, variant: 'badge', onSeeChanges: () => {} }
		}).body;
		expect(html).toContain('Last tested on 825c339, 2 commits behind');
		expect(html).toContain('Changes since 825c339');
	});

	test('pill variant shows short text with a status title', () => {
		const html = render(TestStatusBadge, {
			props: { data: FAILING_VISUAL, variant: 'pill' }
		}).body;
		expect(html).toContain('data-variant="pill"');
		expect(html).toContain('1 test failing');
		expect(html).toContain('Tested, failing · 1 test failing · today 07:31');
	});

	test('mini variant is icon-only with an accessible label', () => {
		const html = render(TestStatusBadge, {
			props: { data: TESTED_UNIT, variant: 'mini' }
		}).body;
		expect(html).toContain('data-variant="mini"');
		expect(html).toContain('aria-label="Tested on this version"');
		expect(html).not.toContain('>Tested<');
	});

	test('pill and mini render nothing without data', () => {
		const pill = render(TestStatusBadge, { props: { data: null, variant: 'pill' } }).body;
		expect(pill.replace(/<!--.*?-->/g, '').trim()).toBe('');
		const mini = render(TestStatusBadge, { props: { data: null, variant: 'mini' } }).body;
		expect(mini.replace(/<!--.*?-->/g, '').trim()).toBe('');
	});

	test('card variant keeps the run number when onOpenRuns is omitted', () => {
		const html = render(TestStatusBadge, {
			props: { data: FAILING_VISUAL, variant: 'card' }
		}).body;
		expect(html).toContain('#4653');
		expect(html).toContain('today 07:31');
	});
});
