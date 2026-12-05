import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyTrackerTask } from '../../src/utils/agents-providers/classifyTrackerTask';

const unitId = 'function.agents-providers-classify-tracker-task';
const symbol = 'classifyTrackerTask';

test('hard-first: hard markers win over other keywords', () => {
	const cases = [
		{ name: 'race condition beats fix', input: { title: 'Fix the race condition in the queue' } },
		{ name: 'bracketed hard marker', input: { title: '[hard] Add a toggle' } }
	];
	expect(classifyTrackerTask(cases[0].input)).toBe('hard');
	expect(classifyTrackerTask(cases[1].input)).toBe('hard');
	recordExampleCases(
		{ unitId, symbol, state: 'hard-first', evidence: 'examples-cases', file: 'hard-first.json' },
		cases.map((item) => ({ ...item, output: classifyTrackerTask(item.input) }))
	);
});

test('rule-priority: earlier rules win within a title', () => {
	const cases = [
		{ name: 'deploy beats production wording', input: { title: 'Deploy the Hub to production' } },
		{ name: 'docs precedes bugfix', input: { title: 'Fix the README typo' } }
	];
	expect(classifyTrackerTask(cases[0].input)).toBe('ops');
	expect(classifyTrackerTask(cases[1].input)).toBe('docs');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rule-priority',
			evidence: 'examples-cases',
			file: 'rule-priority.json'
		},
		cases.map((item) => ({ ...item, output: classifyTrackerTask(item.input) }))
	);
});

test('each-kind: remaining kinds are matched from keywords', () => {
	const cases = [
		{ name: 'refactor keyword', input: { title: 'Refactor the parser' } },
		{ name: 'chore keyword', input: { title: 'Bump the linter' } },
		{ name: 'bugfix keyword', input: { title: 'App crash on start' } },
		{ name: 'test keyword', input: { title: 'Add e2e coverage' } },
		{ name: 'triage keyword', input: { title: 'Investigate memory growth' } }
	];
	const expected = ['refactor', 'chore', 'bugfix', 'test', 'triage'];
	cases.forEach((item, index) => {
		expect(classifyTrackerTask(item.input)).toBe(expected[index]);
	});
	recordExampleCases(
		{ unitId, symbol, state: 'each-kind', evidence: 'examples-cases', file: 'each-kind.json' },
		cases.map((item) => ({ ...item, output: classifyTrackerTask(item.input) }))
	);
});

test('title-over-notes: a title match beats notes', () => {
	const input = {
		title: 'Update the README',
		notes: 'the build is broken, deploy to production'
	};
	expect(classifyTrackerTask(input)).toBe('docs');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'title-over-notes',
			evidence: 'examples-cases',
			file: 'title-over-notes.json'
		},
		[{ name: 'title docs match beats notes ops match', input, output: 'docs' }]
	);
});

test('notes-fallback: notes are used when the title matches nothing', () => {
	const input = { title: 'Add a toggle', notes: 'there is a crash' };
	expect(classifyTrackerTask(input)).toBe('bugfix');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'notes-fallback',
			evidence: 'examples-cases',
			file: 'notes-fallback.json'
		},
		[{ name: 'unmatched title falls back to notes crash', input, output: 'bugfix' }]
	);
});

test('default-feature: unmatched or empty items are features', () => {
	const cases = [
		{ name: 'unmatched title', input: { title: 'Add a toggle' } },
		{ name: 'empty item', input: {} },
		{ name: 'null title and notes', input: { title: null, notes: null } }
	];
	cases.forEach((item) => {
		expect(classifyTrackerTask(item.input)).toBe('feature');
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'default-feature',
			evidence: 'examples-cases',
			file: 'default-feature.json'
		},
		cases.map((item) => ({ ...item, output: 'feature' }))
	);
});
