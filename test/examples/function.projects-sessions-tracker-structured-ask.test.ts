import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerFlagKind,
	trackerStructuredAsk
} from '../../src/utils/projects-sessions/trackerStructuredAsk';

const openFlag = {
	needs_daniel: 1,
	resolved: 0,
	status: 'in_progress',
	question: '  Choose a deployment plan?  ',
	options: [{ label: 'Deploy now', recommended: true }, { label: 'Wait for review' }]
};

function record(state: string, cases: { name: string; input: unknown; output: unknown }[]) {
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-structured-ask',
			symbol: 'trackerFlagKind',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Ignores absent resolved and ignored flags', () => {
	const inputs = [
		{ needs_daniel: 0 },
		{ ...openFlag, resolved: 1 },
		{ ...openFlag, status: 'ignored' }
	];
	const outputs = inputs.map((item) => trackerFlagKind(item));
	const structured = inputs.map((item) => trackerStructuredAsk(item));
	expect(outputs).toEqual([null, null, null]);
	expect(structured).toEqual([false, false, false]);
	record('ignores-absent-resolved-and-ignored-flags', [
		...inputs.map((input, index) => ({
			name: ['absent', 'resolved', 'ignored'][index],
			input,
			output: outputs[index]
		})),
		...inputs.map((input, index) => ({
			name: `structured result ${index + 1}`,
			input,
			output: structured[index]
		}))
	]);
});

test('Recognizes an actionable choice list', () => {
	const encoded = { ...openFlag, options: JSON.stringify(openFlag.options) };
	const items = [openFlag, encoded];
	const kinds = items.map((item) => trackerFlagKind(item));
	const asks = items.map((item) => trackerStructuredAsk(item));
	expect(kinds).toEqual(['ask', 'ask']);
	expect(asks).toEqual([true, true]);
	record('recognizes-an-actionable-choice-list', [
		{ name: 'native choice array', input: openFlag, output: kinds[0] },
		{ name: 'JSON encoded choices', input: encoded, output: kinds[1] }
	]);
	record('recognizes-an-actionable-choice-list', [
		{ name: 'native choice array structured result', input: openFlag, output: asks[0] },
		{ name: 'JSON choices structured result', input: encoded, output: asks[1] }
	]);
});

test('Classifies a Chief of Staff message before options', () => {
	const input = { ...openFlag, question: 'CoS: please inspect the session', options: null };
	const kind = trackerFlagKind(input);
	const structured = trackerStructuredAsk(input);
	expect(kind).toBe('ping');
	expect(structured).toBe(false);
	record('classifies-a-chief-of-staff-message-before-options', [
		{ name: 'Chief of Staff message', input, output: kind }
	]);
	record('classifies-a-chief-of-staff-message-before-options', [
		{ name: 'structured ask result', input, output: structured }
	]);
});

test('Rejects incomplete decision choices', () => {
	const inputs = [
		{ ...openFlag, question: null },
		{ ...openFlag, options: '{ unreadable' },
		{ ...openFlag, options: [{ label: 'Only one', recommended: true }] },
		{ ...openFlag, options: [openFlag.options[0], { label: ' ' }] },
		{
			...openFlag,
			options: [
				{ label: 'First', recommended: true },
				{ label: 'Second', recommended: true }
			]
		}
	];
	const kinds = inputs.map((item) => trackerFlagKind(item));
	const asks = inputs.map((item) => trackerStructuredAsk(item));
	expect(kinds).toEqual(Array(5).fill('needs-options'));
	expect(asks).toEqual(Array(5).fill(false));
	record('rejects-incomplete-decision-choices', [
		...inputs.map((input, index) => ({
			name: [
				'missing question',
				'unreadable JSON',
				'one option',
				'empty label',
				'multiple recommendations'
			][index],
			input,
			output: kinds[index]
		}))
	]);
	record('rejects-incomplete-decision-choices', [
		...inputs.map((input, index) => ({
			name: `structured ask result ${index + 1}`,
			input,
			output: asks[index]
		}))
	]);
});
