import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TestBreakdownSheet from '../../../src/components/projects-sessions/hub-home/TestBreakdownSheet.svelte';
import ScreenshotCaseRow from '../../../src/components/projects-sessions/hub-home/ScreenshotCaseRow.svelte';
import UnitTestRow from '../../../src/components/projects-sessions/hub-home/UnitTestRow.svelte';
import type { TestBreakdownData } from '../../../src/components/projects-sessions/hub-home/testBreakdown.types';

const text = (html: string) =>
	html
		.replace(/<!--.*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');

const data: TestBreakdownData = {
	name: 'Sample part',
	status: 'failing',
	commitSha: 'abcdef1234',
	cases: [{ id: 'c', name: 'Default on phone', result: 'ok', durationMs: 1200, matchPercent: 93 }],
	units: [
		{
			id: 'u',
			name: 'Saves once',
			description: 'A retry saves once.',
			result: 'fail',
			durationMs: 40,
			failure: 'Expected 1 saved row, found 2.'
		}
	]
};

test('the sheet totals both kinds of test and lists each one', () => {
	const body = text(render(TestBreakdownSheet, { props: { data, onClose: () => {} } }).body);
	for (const part of ['2 of 2', '1 · 1 failed', '1.2 s', 'abcdef1', 'Default on phone'])
		expect(body).toContain(part);
	expect(body).toContain('Expected 1 saved row, found 2.');
});

test('a screenshot case shows its captures only when open', () => {
	const row = { ...data.cases[0]!, captures: [{ label: 'Built', src: 'built.png' }] };
	expect(render(ScreenshotCaseRow, { props: { row } }).body).not.toContain('built.png');
	const open = render(ScreenshotCaseRow, { props: { row, open: true } }).body;
	expect(open).toContain('built.png');
	expect(text(open)).toContain('No tolerance approved.');
});

test('a running unit test shows no time and History only with a handler', () => {
	const running = { ...data.units[0]!, result: 'run' as const, failure: null };
	const body = text(render(UnitTestRow, { props: { test: running } }).body);
	expect(body).toContain('Running');
	expect(body).not.toContain('40 ms');
	expect(body).not.toContain('History');
});
