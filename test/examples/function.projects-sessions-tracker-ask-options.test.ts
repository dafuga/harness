import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	chosenTrackerAskOption,
	normalizeTrackerAskConfirm,
	normalizeTrackerAskOptions,
	trackerAskOptionFromWord,
	trackerAskOptions
} from '../../src/utils/projects-sessions/trackerAskOptions';

const unitId = 'function.projects-sessions-tracker-ask-options';

function errorOf(call: () => unknown): { message: string; status?: number } | null {
	try {
		call();
		return null;
	} catch (caught) {
		return caught as { message: string; status?: number };
	}
}

function record(state: string, symbol: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('valid options are trimmed and serialized, from a list or JSON text', () => {
	const input = [{ label: ' Ship ', effect: ' merges ', recommended: true }, { label: 'Wait' }];
	const expected =
		'[{"label":"Ship","effect":"merges","recommended":true},{"label":"Wait","effect":""}]';
	expect(normalizeTrackerAskOptions(input)).toBe(expected);
	expect(normalizeTrackerAskOptions(JSON.stringify(input))).toBe(expected);
	expect(normalizeTrackerAskOptions(null)).toBeNull();
	expect(normalizeTrackerAskOptions('')).toBeNull();
	expect(normalizeTrackerAskOptions(undefined)).toBeNull();
	record('stores-trimmed-json', 'normalizeTrackerAskOptions', [
		{ name: 'list input is trimmed and serialized', input, output: expected },
		{
			name: 'JSON text input is serialized the same way',
			input: JSON.stringify(input),
			output: expected
		},
		{ name: 'null, empty and undefined clear the options', input: null, output: null }
	]);
});

test('the list must hold two to four options', () => {
	const one = [{ label: 'a' }];
	const five = ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label }));
	const notJson = 'not json';
	const object = { label: 'a' };
	const noLabel = [{ label: ' ' }, { label: 'b' }];
	const cases = [
		{ input: one, message: 'options need 2 to 4 choices' },
		{ input: five, message: 'options need 2 to 4 choices' },
		{ input: notJson, message: 'options must be a list of 2 to 4 choices' },
		{ input: object, message: 'options must be a list of 2 to 4 choices' },
		{ input: [1, 2], message: 'each option needs a label' },
		{ input: noLabel, message: 'each option needs a label' }
	];
	const recorded = cases.map(({ input, message }) => {
		const error = errorOf(() => normalizeTrackerAskOptions(input));
		expect(error?.message).toBe(message);
		expect(error?.status).toBe(400);
		return { name: `refuses ${message}`, input, error: message };
	});
	record('count-and-shape', 'normalizeTrackerAskOptions', recorded);
});

test('labels are distinct, never Other, with one recommendation', () => {
	expect(() => normalizeTrackerAskOptions([{ label: 'Yes' }, { label: 'yes' }])).toThrow(
		'option labels must be distinct'
	);
	expect(() => normalizeTrackerAskOptions([{ label: 'Yes' }, { label: 'Other idea' }])).toThrow(
		'"Other" is always offered for a written answer; do not add it'
	);
	expect(() =>
		normalizeTrackerAskOptions([
			{ label: 'a', recommended: true },
			{ label: 'b', recommended: true }
		])
	).toThrow('mark at most one option as recommended');
	expect(() => normalizeTrackerAskOptions([{ label: 'Otherwise' }, { label: 'b' }])).not.toThrow();
	record('label-rules', 'normalizeTrackerAskOptions', [
		{
			name: 'duplicate labels are refused',
			input: [{ label: 'Yes' }, { label: 'yes' }],
			error: 'option labels must be distinct'
		},
		{
			name: 'Other label is refused',
			input: [{ label: 'Yes' }, { label: 'Other idea' }],
			error: '"Other" is always offered for a written answer; do not add it'
		},
		{
			name: 'two recommendations are refused',
			input: [
				{ label: 'a', recommended: true },
				{ label: 'b', recommended: true }
			],
			error: 'mark at most one option as recommended'
		},
		{
			name: 'Otherwise is allowed',
			input: [{ label: 'Otherwise' }, { label: 'b' }],
			output: 'accepted'
		}
	]);
});

test('overlong labels and effects are refused', () => {
	const longLabel = 'a'.repeat(81);
	const longEffect = 'e'.repeat(401);
	expect(() => normalizeTrackerAskOptions([{ label: longLabel }, { label: 'b' }])).toThrow(
		'option label is over 80 characters'
	);
	expect(() =>
		normalizeTrackerAskOptions([{ label: 'a', effect: longEffect }, { label: 'b' }])
	).toThrow('option effect is over 400 characters');
	expect(() =>
		normalizeTrackerAskOptions([{ label: 'a'.repeat(80) }, { label: 'b', effect: 'e'.repeat(400) }])
	).not.toThrow();
	record('length-limits', 'normalizeTrackerAskOptions', [
		{
			name: 'label of 81 characters is refused',
			input: [{ label: longLabel }, { label: 'b' }],
			error: 'option label is over 80 characters'
		},
		{
			name: 'effect of 401 characters is refused',
			input: [{ label: 'a', effect: longEffect }, { label: 'b' }],
			error: 'option effect is over 400 characters'
		},
		{
			name: 'label of 80 and effect of 400 pass',
			input: [{ label: 'a'.repeat(80) }, { label: 'b', effect: 'e'.repeat(400) }],
			output: 'accepted'
		}
	]);
});

test('CLI words and stored text are decoded', () => {
	expect(trackerAskOptionFromWord(' Ship = merge a=b ')).toEqual({
		label: 'Ship',
		effect: 'merge a=b'
	});
	expect(trackerAskOptionFromWord(' Wait ')).toEqual({ label: 'Wait', effect: '' });
	expect(trackerAskOptions('[{"label":"a","effect":""}]')).toEqual([{ label: 'a', effect: '' }]);
	expect(trackerAskOptions(null)).toEqual([]);
	expect(trackerAskOptions('bad')).toEqual([]);
	expect(trackerAskOptions('{}')).toEqual([]);
	record('word-and-stored-readers', 'trackerAskOptionFromWord', [
		{
			name: 'word with label and effect is split on first equals',
			input: ' Ship = merge a=b ',
			output: { label: 'Ship', effect: 'merge a=b' }
		},
		{
			name: 'word without equals has an empty effect',
			input: ' Wait ',
			output: { label: 'Wait', effect: '' }
		},
		{ name: 'unreadable or non-list stored text is empty', input: 'bad', output: [] }
	]);
});

test('confirm kinds and chosen option numbers are validated', () => {
	expect(normalizeTrackerAskConfirm('money')).toBe('money');
	expect(normalizeTrackerAskConfirm('none')).toBeNull();
	expect(normalizeTrackerAskConfirm(null)).toBeNull();
	expect(normalizeTrackerAskConfirm('')).toBeNull();
	expect(() => normalizeTrackerAskConfirm('other')).toThrow(
		'confirm must be one of deploy, money, secret'
	);
	const stored = '[{"label":"a","effect":""},{"label":"b","effect":""}]';
	expect(chosenTrackerAskOption(stored, '2')).toEqual({
		index: 1,
		option: { label: 'b', effect: '' }
	});
	for (const choice of [0, 3, 1.5]) {
		expect(() => chosenTrackerAskOption(stored, choice)).toThrow('option must be 1 to 2');
	}
	const missing = errorOf(() => chosenTrackerAskOption(null, 1));
	expect(missing?.message).toBe('this ask has no options');
	expect(missing?.status).toBe(409);
	record('confirm-and-choice', 'chosenTrackerAskOption', [
		{ name: 'money is kept as the confirm kind', input: 'money', output: 'money' },
		{
			name: 'choice 2 resolves to the second option',
			input: { stored, choice: '2' },
			output: { index: 1, option: { label: 'b', effect: '' } }
		},
		{ name: 'choice 0 is refused', input: { stored, choice: 0 }, error: 'option must be 1 to 2' },
		{
			name: 'an ask without options is a conflict',
			input: { stored: null, choice: 1 },
			error: 'this ask has no options'
		}
	]);
});
