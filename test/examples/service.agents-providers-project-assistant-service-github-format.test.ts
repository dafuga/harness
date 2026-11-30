import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	positiveInt,
	str,
	arr,
	issueLine,
	sourceOf
} from '../../src/services/agents-providers/project-assistant-service/githubFormat';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';

const unitId = 'service.agents-providers-project-assistant-service-github-format';

function serializableValue(value: unknown): unknown {
	if (value === undefined) return '<undefined>';
	if (typeof value === 'number' && Number.isNaN(value)) return 'NaN';
	if (value === Infinity) return 'Infinity';
	return value;
}

function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases(
		{ unitId, symbol: 'issueLine', state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('positiveInt returns safe integers of 1 or more, from numbers or numeric strings', () => {
	const inputs = [5, '12', ' 7 ', true];
	const outputs = inputs.map(positiveInt);
	expect(positiveInt(5)).toBe(5);
	expect(positiveInt('12')).toBe(12);
	expect(positiveInt(' 7 ')).toBe(7);
	expect(positiveInt(true)).toBe(1);
	expect(outputs).toEqual([5, 12, 7, 1]);
	record(
		'positive-int-accepts-numeric-values',
		inputs.map((input, index) => ({
			name: `accepts ${String(input)}`,
			input,
			output: outputs[index]
		}))
	);
});

test('positiveInt throws a ProjectAssistantError for zero, negatives, fractions, text, null and unsafe numbers', () => {
	const inputs: unknown[] = [0, -3, 1.5, 'abc', '', null, undefined, {}, NaN, Infinity, 2 ** 53];
	const cases = inputs.map((input) => {
		let caught: unknown;
		try {
			positiveInt(input);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(ProjectAssistantError);
		const message = caught instanceof ProjectAssistantError ? caught.message : '';
		expect(message).toBe('A positive number is required.');
		return {
			name: `rejects ${String(input)}`,
			input: { value: serializableValue(input) },
			output: { error: message }
		};
	});
	record('positive-int-rejects-everything-else', cases);
});

test('str truncates to 200 characters by default or to a given max and returns an empty string for non-strings', () => {
	const inputs: unknown[] = ['x'.repeat(250), 'abcdef', 'hi', 5, null, undefined, { a: 1 }];
	const outputs = [
		str(inputs[0]),
		str(inputs[1], 3),
		...inputs.slice(2).map((value) => str(value))
	];
	expect(outputs[0].length).toBe(200);
	expect(outputs.slice(1)).toEqual(['abc', 'hi', '', '', '', '']);
	record(
		'str-truncates-and-ignores-non-strings',
		inputs.map((input, index) => ({
			name: `formats value ${index + 1}`,
			input: { value: input, max: index === 1 ? 3 : 200 },
			output: outputs[index]
		}))
	);
});

test('arr keeps object entries from an array and returns an empty array for anything else', () => {
	const input = [{ a: 1 }, null, 'text', 3, undefined, { b: 2 }];
	const result = arr(input);
	const others: unknown[] = ['not array', null, { length: 1 }, undefined];
	const outputs = others.map(arr);
	expect(result).toEqual([{ a: 1 }, { b: 2 }]);
	expect(outputs).toEqual([[], [], [], []]);
	record('arr-keeps-only-objects', [
		{ name: 'filters array entries', input: { value: input }, output: result },
		...others.map((value, index) => ({
			name: `returns empty for value ${index + 1}`,
			input: { value: value === undefined ? '<undefined>' : value },
			output: outputs[index]
		}))
	]);
});

test('issueLine shows kind, number, state, title and labels', () => {
	const input = {
		number: 7,
		state: 'open',
		title: 'Crash on save',
		labels: [{ name: 'bug' }, { name: 'p1' }]
	};
	const output = issueLine(input);
	expect(output).toBe('Issue #7 [open] Crash on save (labels: bug,p1)');
	record('issue-line-formats-issue-with-labels', [
		{ name: 'formats labelled issue', input, output }
	]);
});

test('issueLine says PR for pull requests and drops the labels suffix when there are none', () => {
	const base = { number: 9, state: 'closed', title: 'Fix it' };
	const inputs = [
		{ ...base, pull_request: { url: 'https://api.github.com/x' } },
		{ ...base, labels: [] },
		{ ...base, labels: 'bad' }
	];
	const outputs = inputs.map(issueLine);
	const partial = issueLine({
		number: 1,
		state: 'open',
		title: 'T',
		labels: [{ name: 'bug' }, { nope: true }]
	});
	expect(outputs).toEqual([
		'PR #9 [closed] Fix it',
		'Issue #9 [closed] Fix it',
		'Issue #9 [closed] Fix it'
	]);
	expect(partial).toBe('Issue #1 [open] T (labels: bug,)');
	record('issue-line-marks-pull-requests-and-omits-empty-labels', [
		...inputs.map((input, index) => ({
			name: `formats kind ${index + 1}`,
			input,
			output: outputs[index]
		})),
		{
			name: 'keeps empty label entry',
			input: { labels: [{ name: 'bug' }, { nope: true }] },
			output: partial
		}
	]);
});

test('issueLine truncates the title to 200, the state to 10 and each label to 40 characters', () => {
	const input = {
		number: 3,
		state: 'abcdefghijklmnop',
		title: 't'.repeat(300),
		labels: [{ name: 'l'.repeat(60) }]
	};
	const output = issueLine(input);
	const expected = 'Issue #3 [abcdefghij] ' + 't'.repeat(200) + ' (labels: ' + 'l'.repeat(40) + ')';
	expect(output).toBe(expected);
	record('issue-line-truncates-long-fields', [{ name: 'truncates fields', input, output }]);
});

test('sourceOf returns a source for github.com https URLs and nothing otherwise', () => {
	const url = 'https://github.com/o/r/issues/1';
	const inputs = [
		{ html_url: url },
		{ html_url: 'http://github.com/o/r' },
		{ html_url: 'https://evil.example.com/https://github.com/' },
		{},
		{ html_url: 42 },
		{ html_url: 'https://github.com/' + 'a'.repeat(400) }
	];
	const outputs = inputs.map((input) => sourceOf(input, 'Issue #1'));
	expect(outputs).toEqual([
		[{ label: 'Issue #1', url }],
		[],
		[],
		[],
		[],
		[{ label: 'Issue #1', url: ('https://github.com/' + 'a'.repeat(400)).slice(0, 300) }]
	]);
	record(
		'source-of-accepts-only-github-urls',
		inputs.map((input, index) => ({
			name: `checks URL ${index + 1}`,
			input: { item: input, label: 'Issue #1' },
			output: outputs[index]
		}))
	);
});
