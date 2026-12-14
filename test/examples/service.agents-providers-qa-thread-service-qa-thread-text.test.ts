import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { QaRunbookStep, QaTask } from '../../src/core/agents-providers/qaThread.types';
import {
	parseQaSteps,
	qaParentText,
	qaReminderText,
	qaStepsText
} from '../../src/services/agents-providers/qa-thread-service/qaThreadText';

const task: QaTask = {
	issue: 12,
	title: 'Logo <b> & saves',
	issueUrl: 'https://github.com/acme/app/issues/12',
	fixPr: 9,
	fixPrUrl: 'https://github.com/acme/app/pull/9',
	mergeSha: 'abc',
	instructions: 'x',
	instructionsSource: 'issue-steps'
};
const unitId = 'service.agents-providers-qa-thread-service-qa-thread-text',
	evidence = 'examples-cases';
const recordMetadata = (symbol: string) => ({ unitId, symbol, evidence });

test('the parent message has a title line, issue and fix links, the environment and report-back line', () => {
	const output = qaParentText(
		{ ...task, title: 'Logo saves' },
		'https://staging.example.com',
		'feat/x'
	);
	expect(output).toBe(
		[
			'*Staging QA · #12 Logo saves*',
			'',
			'• *Issue and fix* <https://github.com/acme/app/issues/12|Issue #12> · <https://github.com/acme/app/pull/9|Fix PR #9>',
			'• *Environment* <https://staging.example.com|Staging> (feat/x)',
			'• *Report back* React :white_check_mark: for pass or :x: for fail, and reply in this thread with what you observed.'
		].join('\n')
	);
	recordExampleCases(
		{
			...recordMetadata('qaParentText'),
			state: 'parent-text-has-title-links-and-instructions',
			file: 'parent-text-has-title-links-and-instructions.json'
		},
		[
			{
				name: 'parent message',
				input: {
					task: { ...task, title: 'Logo saves' },
					stagingUrl: 'https://staging.example.com',
					stagingBranch: 'feat/x'
				},
				output
			}
		]
	);
});
test('the title and branch have & < > escaped for Slack', () => {
	const output = qaParentText(task, 'https://staging.example.com', 'feat/x & y');
	expect(output).toContain('*Staging QA · #12 Logo &lt;b&gt; &amp; saves*');
	expect(output).toContain('(feat/x &amp; y)');
	recordExampleCases(
		{
			...recordMetadata('qaParentText'),
			state: 'parent-text-escapes-slack-markup',
			file: 'parent-text-escapes-slack-markup.json'
		},
		[
			{
				name: 'escaped markup',
				input: { task, stagingUrl: 'https://staging.example.com', stagingBranch: 'feat/x & y' },
				output
			}
		]
	);
});

test('a credential-shaped string in the title is replaced by [redacted]', () => {
	const title = 'tok ' + 'xox' + 'b-1234567890-abcdefgh';
	const output = qaParentText({ ...task, title }, 'https://s.example.com', 'main');
	expect(output).toContain('*Staging QA · #12 tok [redacted]*');
	expect(output).not.toContain('abcdefgh');
	recordExampleCases(
		{
			...recordMetadata('qaParentText'),
			state: 'parent-text-redacts-secrets',
			file: 'parent-text-redacts-secrets.json'
		},
		[
			{
				name: 'redacted title',
				input: {
					task: { ...task, title },
					stagingUrl: 'https://s.example.com',
					stagingBranch: 'main'
				},
				output
			}
		]
	);
});

test('the reminder names the issue and says it is still waiting', () => {
	const output = qaReminderText(task);
	expect(output).toBe(
		'*Staging QA reminder · #12 Logo &lt;b&gt; &amp; saves*\nStill waiting for a pass or fail on staging.'
	);
	recordExampleCases(
		{
			...recordMetadata('qaReminderText'),
			state: 'reminder-text-is-title-and-waiting-line',
			file: 'reminder-text-is-title-and-waiting-line.json'
		},
		[{ name: 'waiting reminder', input: { task }, output }]
	);
});

test('steps are numbered and each is followed by an indented Expected line, escaped', () => {
	const steps: QaRunbookStep[] = [
		{ action: 'Open <a>', expected: 'See & ok' },
		{ action: 'b', expected: 'c' }
	];
	const output = qaStepsText(steps);
	const emptyOutput = qaStepsText([]);

	expect(output).toBe('1. Open &lt;a&gt;\n    Expected: See &amp; ok\n2. b\n    Expected: c');
	expect(emptyOutput).toBe('');
	recordExampleCases(
		{
			...recordMetadata('qaStepsText'),
			state: 'steps-text-numbers-steps-with-expected-lines',
			file: 'steps-text-numbers-steps-with-expected-lines.json'
		},
		[
			{ name: 'numbered steps', input: { steps }, output },
			{ name: 'no steps', input: { steps: [] }, output: emptyOutput }
		]
	);
});

test('parseQaSteps extracts the JSON array from surrounding text and trims and caps each field at 300 characters', () => {
	const prose = 'Here you go: [{"action":" Click save ","expected":"Toast appears"}] done';
	const proseOutput = parseQaSteps(prose);
	const longReply = JSON.stringify([{ action: 'a'.repeat(400), expected: ' ' + 'b'.repeat(400) }]);
	const longOutput = parseQaSteps(longReply);
	const twelveReply = JSON.stringify(
		Array.from({ length: 12 }, (_, index) => ({
			action: `step ${index + 1}`,
			expected: `result ${index + 1}`
		}))
	);
	const twelveOutput = parseQaSteps(twelveReply);
	expect(proseOutput).toEqual([{ action: 'Click save', expected: 'Toast appears' }]);
	expect(longOutput[0]?.action).toHaveLength(300);
	expect(longOutput[0]?.expected).toBe('b'.repeat(300));
	expect(twelveOutput).toHaveLength(12);
	recordExampleCases(
		{
			...recordMetadata('parseQaSteps'),
			state: 'parse-steps-accepts-json-array-inside-prose',
			file: 'parse-steps-accepts-json-array-inside-prose.json'
		},
		[
			{ name: 'array inside prose', input: { raw: prose }, output: proseOutput },
			{ name: 'capped fields', input: { raw: longReply }, output: longOutput },
			{ name: 'twelve steps', input: { raw: twelveReply }, output: twelveOutput }
		]
	);
});

test('parseQaSteps returns an empty list for non-JSON, empty, too long or partly invalid replies', () => {
	const malformed = [
		'no json here',
		'[]',
		'{"a":1}',
		'[{"action":"a"}]',
		'[null]',
		'[{"action":" ","expected":"b"}]',
		'[{"action":1,"expected":"b"}]',
		'[{"action":"a","expected":"b"},{"action":"c"}]',
		JSON.stringify(Array.from({ length: 13 }, () => ({ action: 'a', expected: 'b' }))),
		'[not json]'
	];
	const outputs = malformed.map((raw) => parseQaSteps(raw));
	outputs.forEach((output) => expect(output).toEqual([]));
	recordExampleCases(
		{
			...recordMetadata('parseQaSteps'),
			state: 'parse-steps-rejects-anything-malformed',
			file: 'parse-steps-rejects-anything-malformed.json'
		},
		malformed.map((raw, index) => ({
			name: `invalid reply ${index + 1}`,
			input: { raw },
			output: outputs[index] ?? []
		}))
	);
});
