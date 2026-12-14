import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyTrackerTask } from '../../src/utils/agents-providers/classifyTrackerTask';

const recorded = {
	unitId: 'function.agents-providers-classify-tracker-task',
	symbol: 'classifyTrackerTask',
	evidence: 'examples-cases'
};

test('Classifies a fix title as a bugfix', () => {
	const input = { title: 'Fix crash on login' };
	const output = classifyTrackerTask(input);
	expect(output).toBe('bugfix');
	recordExampleCases(
		{
			...recorded,
			state: 'classifies-a-fix-title-as-a-bugfix',
			file: 'classifies-a-fix-title-as-a-bugfix.json'
		},
		[{ name: 'fix title', input, output }]
	);
});

test('Lets the title win over the notes', () => {
	const input = { title: 'Update README wording', notes: 'fix the crash' };
	const output = classifyTrackerTask(input);
	expect(output).toBe('docs');
	recordExampleCases(
		{
			...recorded,
			state: 'lets-the-title-win-over-the-notes',
			file: 'lets-the-title-win-over-the-notes.json'
		},
		[{ name: 'title over notes', input, output }]
	);
});

test('Falls back to the notes when the title matches nothing', () => {
	const input = { title: 'Add a profile page', notes: 'Write e2e tests' };
	const output = classifyTrackerTask(input);
	expect(output).toBe('test');
	recordExampleCases(
		{
			...recorded,
			state: 'falls-back-to-the-notes-when-the-title-matches-nothing',
			file: 'falls-back-to-the-notes-when-the-title-matches-nothing.json'
		},
		[{ name: 'notes fallback', input, output }]
	);
});

test('Defaults to feature without any match', () => {
	const titledInput = { title: 'Add a profile page' };
	const titledOutput = classifyTrackerTask(titledInput);
	const emptyInput = {};
	const emptyOutput = classifyTrackerTask(emptyInput);
	expect(titledOutput).toBe('feature');
	expect(emptyOutput).toBe('feature');
	recordExampleCases(
		{
			...recorded,
			state: 'defaults-to-feature-without-any-match',
			file: 'defaults-to-feature-without-any-match.json'
		},
		[
			{ name: 'unmatched title', input: titledInput, output: titledOutput },
			{ name: 'empty item', input: emptyInput, output: emptyOutput }
		]
	);
});
