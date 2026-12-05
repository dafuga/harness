import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyTrackerTask } from '../../src/utils/agents-providers/classifyTrackerTask';

test('Hard markers win over other keywords', () => {
	const cases = [
		{ title: 'Fix the race condition in the queue' },
		{ title: '[hard] Add a toggle' }
	];
	const outputs = cases.map((item) => classifyTrackerTask(item));
	expect(outputs).toEqual(['hard', 'hard']);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'hard-first',
			evidence: 'examples-cases',
			file: 'hard-first.json'
		},
		cases.map((item, index) => ({ name: item.title, input: item, output: outputs[index] }))
	);
});

test('Earlier rules win within a title', () => {
	const cases = [{ title: 'Deploy the Hub to production' }, { title: 'Fix the README typo' }];
	const outputs = cases.map((item) => classifyTrackerTask(item));
	expect(outputs).toEqual(['ops', 'docs']);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'rule-priority',
			evidence: 'examples-cases',
			file: 'rule-priority.json'
		},
		cases.map((item, index) => ({ name: item.title, input: item, output: outputs[index] }))
	);
});

test('Remaining kinds are matched from keywords', () => {
	const cases = [
		{ title: 'Refactor the parser' },
		{ title: 'Bump the linter' },
		{ title: 'App crash on start' },
		{ title: 'Add e2e coverage' },
		{ title: 'Investigate memory growth' }
	];
	const outputs = cases.map((item) => classifyTrackerTask(item));
	expect(outputs).toEqual(['refactor', 'chore', 'bugfix', 'test', 'triage']);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'each-kind',
			evidence: 'examples-cases',
			file: 'each-kind.json'
		},
		cases.map((item, index) => ({ name: item.title, input: item, output: outputs[index] }))
	);
});

test('A title match beats notes', () => {
	const item = {
		title: 'Update the README',
		notes: 'the build is broken, deploy to production'
	};
	const output = classifyTrackerTask(item);
	expect(output).toBe('docs');
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'title-over-notes',
			evidence: 'examples-cases',
			file: 'title-over-notes.json'
		},
		[{ name: 'title docs beats notes ops', input: item, output }]
	);
});

test('Notes are used when the title matches nothing', () => {
	const item = { title: 'Add a toggle', notes: 'there is a crash' };
	const output = classifyTrackerTask(item);
	expect(output).toBe('bugfix');
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'notes-fallback',
			evidence: 'examples-cases',
			file: 'notes-fallback.json'
		},
		[{ name: 'notes crash classifies as bugfix', input: item, output }]
	);
});

test('Unmatched or empty items are features', () => {
	const cases = [{ title: 'Add a toggle' }, {}, { title: null, notes: null }];
	const outputs = cases.map((item) => classifyTrackerTask(item));
	expect(outputs).toEqual(['feature', 'feature', 'feature']);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-classify-tracker-task',
			symbol: 'classifyTrackerTask',
			state: 'default-feature',
			evidence: 'examples-cases',
			file: 'default-feature.json'
		},
		[
			{ name: 'unmatched title is feature', input: cases[0], output: outputs[0] },
			{ name: 'empty item is feature', input: cases[1], output: outputs[1] },
			{ name: 'null title and notes are feature', input: cases[2], output: outputs[2] }
		]
	);
});
