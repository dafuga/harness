import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import TestRunList from '../../src/components/projects-sessions/hub-home/TestRunList.svelte';
import type { TestRunRow } from '../../src/components/projects-sessions/hub-home/testRun.types';

const VISUAL_RUNS: TestRunRow[] = [
	{
		sha: '23e1b99a1234567890abcdef1234567890ab',
		message: 'Visible focus ring on every button',
		time: 'today 07:31',
		status: 'failing',
		runId: 4653,
		passed: 2,
		total: 3,
		matchPercent: 76,
		isCurrent: true
	},
	{
		sha: '825c339f9876543210abcdef1234567890ab',
		message: 'Show the shared empty message',
		time: 'yesterday 18:20',
		status: 'tested',
		runId: 4169,
		passed: 3,
		total: 3,
		matchPercent: 93
	},
	{
		sha: '4441ebf1234567890abcdef1234567890ab',
		message: 'Readable grey text in light mode',
		time: 'Fri 18 Dec 17:02',
		status: 'none'
	}
];

const UNIT_RUNS: TestRunRow[] = [
	{
		sha: '23e1b99a1234567890abcdef1234567890ab',
		message: 'Visible focus ring on every button',
		time: 'today 07:31',
		status: 'tested',
		runId: 4653,
		passed: 12,
		total: 12,
		isCurrent: true
	}
];

describe('TestRunList', () => {
	test('renders visual runs newest first with match pills and You are here', () => {
		const html = render(TestRunList, {
			props: { runs: VISUAL_RUNS, visual: true, onOpenRun: () => {} }
		}).body;
		expect(html).toContain('data-part="TestRunList"');
		expect(html).toContain('>Test runs<');
		expect(html).toContain('Run #4653');
		expect(html).toContain('23e1b99');
		expect(html).toContain('Tested, failing');
		expect(html).toContain('76% like the prototype');
		expect(html).toContain('Run #4169');
		expect(html).toContain('93% like the prototype');
		expect(html).toContain('No test run on this commit');
		expect(html).toContain('Not tested');
		expect(html).toContain('You are here');
		expect(html).toContain('trl-row-current');
		expect(html).toContain(
			'Each run takes pictures on phone, tablet and desktop and compares them with the prototype.'
		);
		expect(html.indexOf('Run #4653')).toBeLessThan(html.indexOf('Run #4169'));
	});

	test('renders unit runs with counts and the contract footer', () => {
		const html = render(TestRunList, { props: { runs: UNIT_RUNS, visual: false } }).body;
		expect(html).toContain('12 of 12 unit tests');
		expect(html).toContain('Each run checks the contract and its failures.');
		expect(html).not.toContain('like the prototype');
	});

	test('shows Run tests now only when the current version is not tested', () => {
		const stale = render(TestRunList, {
			props: { runs: VISUAL_RUNS, visual: true, currentStatus: 'not-tested', onRunTests: () => {} }
		}).body;
		expect(stale).toContain('Run tests now');

		const tested = render(TestRunList, {
			props: { runs: VISUAL_RUNS, visual: true, currentStatus: 'tested', onRunTests: () => {} }
		}).body;
		expect(tested).not.toContain('Run tests now');
	});

	test('renders empty, loading, and error states', () => {
		const empty = render(TestRunList, { props: { runs: [] } }).body;
		expect(empty).toContain('No test runs recorded yet.');

		const loading = render(TestRunList, { props: { runs: [], loading: true } }).body;
		expect(loading).toContain('Loading test runs…');
		expect(loading).toContain('data-kind="loading"');

		const error = render(TestRunList, {
			props: { runs: [], error: 'Test runs unavailable right now.', onRetry: () => {} }
		}).body;
		expect(error).toContain('Test runs unavailable right now.');
		expect(error).toContain('data-kind="error"');
		expect(error).toContain('Try again');
	});
});
