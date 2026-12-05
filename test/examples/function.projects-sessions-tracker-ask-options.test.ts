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
const symbol = 'normalizeTrackerAskOptions';
const storedOptions =
	'[{"label":"Ship","effect":"merges","recommended":true},{"label":"Wait","effect":""}]';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): boolean {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function accepted(name: string, input: unknown, read: (value: never) => unknown) {
	return { name, input, output: read(input as never) };
}

/** Records a refusal only after proving the call threw the expected message. */
function refused(name: string, input: unknown, read: (value: never) => unknown, message: string) {
	let caught: unknown;
	try {
		read(input as never);
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(Error);
	expect((caught as Error).message).toBe(message);
	const status = (caught as { status?: number }).status ?? null;
	return { name, input, error: { message, status } };
}

test('stores-trimmed-json: valid options are trimmed and serialized', () => {
	const input = [{ label: ' Ship ', effect: ' merges ', recommended: true }, { label: 'Wait' }];
	const fromList = normalizeTrackerAskOptions(input);
	const fromText = normalizeTrackerAskOptions(JSON.stringify(input));
	expect(fromList).toBe(storedOptions);
	expect(fromText).toBe(storedOptions);
	expect(normalizeTrackerAskOptions(null)).toBe(null);
	expect(normalizeTrackerAskOptions('')).toBe(null);
	expect(normalizeTrackerAskOptions(undefined)).toBe(null);
	record('stores-trimmed-json', [
		{ name: 'trimmed list is serialized', input, output: fromList },
		{ name: 'trimmed JSON text is serialized', input: JSON.stringify(input), output: fromText },
		accepted('null clears the options', null, normalizeTrackerAskOptions),
		accepted('empty text clears the options', '', normalizeTrackerAskOptions),
		accepted('undefined clears the options', undefined, normalizeTrackerAskOptions)
	]);
});

test('count-and-shape: the list must hold two to four options', () => {
	const one = [{ label: 'a' }];
	const five = ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label }));
	const object = { label: 'a' };
	const numbers = [1, 2];
	const blank = [{ label: ' ' }, { label: 'b' }];
	const count = 'options need 2 to 4 choices';
	const shape = 'options must be a list of 2 to 4 choices';
	const label = 'each option needs a label';
	const cases = [
		refused('one option is refused', one, normalizeTrackerAskOptions, count),
		refused('five options are refused', five, normalizeTrackerAskOptions, count),
		refused('non-JSON text is refused', 'not json', normalizeTrackerAskOptions, shape),
		refused('a single object is refused', object, normalizeTrackerAskOptions, shape),
		refused('numbers are not options', numbers, normalizeTrackerAskOptions, label),
		refused('a blank label is refused', blank, normalizeTrackerAskOptions, label)
	];
	expect(cases.every((item) => item.error.status === 400)).toBe(true);
	record('count-and-shape', cases);
});

test('label-rules: labels are distinct, never Other, with one recommendation', () => {
	const duplicate = [{ label: 'Yes' }, { label: 'yes' }];
	const other = [{ label: 'Yes' }, { label: 'Other idea' }];
	const twoRecommended = [
		{ label: 'a', recommended: true },
		{ label: 'b', recommended: true }
	];
	const otherwise = [{ label: 'Otherwise' }, { label: 'b' }];
	record('label-rules', [
		refused(
			'case-only duplicates are refused',
			duplicate,
			normalizeTrackerAskOptions,
			'option labels must be distinct'
		),
		refused(
			'an Other label is refused',
			other,
			normalizeTrackerAskOptions,
			'"Other" is always offered for a written answer; do not add it'
		),
		refused(
			'two recommendations are refused',
			twoRecommended,
			normalizeTrackerAskOptions,
			'mark at most one option as recommended'
		),
		accepted('Otherwise is not the reserved Other label', otherwise, normalizeTrackerAskOptions)
	]);
});

test('length-limits: overlong labels and effects are refused', () => {
	const longLabel = [{ label: 'a'.repeat(81) }, { label: 'b' }];
	const longEffect = [{ label: 'a', effect: 'e'.repeat(401) }, { label: 'b' }];
	const maxLabel = [{ label: 'a'.repeat(80) }, { label: 'b' }];
	const maxEffect = [{ label: 'a', effect: 'e'.repeat(400) }, { label: 'b' }];
	record('length-limits', [
		refused(
			'an 81-character label is refused',
			longLabel,
			normalizeTrackerAskOptions,
			'option label is over 80 characters'
		),
		refused(
			'a 401-character effect is refused',
			longEffect,
			normalizeTrackerAskOptions,
			'option effect is over 400 characters'
		),
		accepted('an 80-character label passes', maxLabel, normalizeTrackerAskOptions),
		accepted('a 400-character effect passes', maxEffect, normalizeTrackerAskOptions)
	]);
});

test('word-and-stored-readers: CLI words and stored text are decoded', () => {
	const word = ' Ship = merge a=b ';
	const stored = '[{"label":"a","effect":""}]';
	expect(trackerAskOptionFromWord(word)).toEqual({ label: 'Ship', effect: 'merge a=b' });
	expect(trackerAskOptionFromWord(' Wait ')).toEqual({ label: 'Wait', effect: '' });
	expect(trackerAskOptions(stored)).toEqual([{ label: 'a', effect: '' }]);
	expect(trackerAskOptions(null)).toEqual([]);
	expect(trackerAskOptions('bad')).toEqual([]);
	expect(trackerAskOptions('{}')).toEqual([]);
	record('word-and-stored-readers', [
		accepted(
			'CLI word with an effect is split on the first equals',
			word,
			trackerAskOptionFromWord
		),
		accepted('CLI word without an effect has an empty effect', ' Wait ', trackerAskOptionFromWord),
		accepted('stored JSON list is decoded', stored, trackerAskOptions),
		accepted('null stored text reads as no options', null, trackerAskOptions),
		accepted('unreadable stored text reads as no options', 'bad', trackerAskOptions),
		accepted('stored non-list JSON reads as no options', '{}', trackerAskOptions)
	]);
});

test('confirm-and-choice: confirm kinds and chosen option numbers are validated', () => {
	const stored = '[{"label":"a","effect":""},{"label":"b","effect":""}]';
	const choose = (choice: unknown) => chosenTrackerAskOption(stored, choice as string);
	const choiceMessage = 'option must be 1 to 2';
	expect(normalizeTrackerAskConfirm('money')).toBe('money');
	expect(normalizeTrackerAskConfirm('none')).toBe(null);
	expect(normalizeTrackerAskConfirm(null)).toBe(null);
	expect(normalizeTrackerAskConfirm('')).toBe(null);
	expect(choose('2')).toEqual({ index: 1, option: { label: 'b', effect: '' } });
	const noOptions = refused(
		'a choice on an ask without options is refused',
		1,
		(value) => chosenTrackerAskOption(null, value),
		'this ask has no options'
	);
	expect(noOptions.error.status).toBe(409);
	record('confirm-and-choice', [
		accepted('confirm kind money is kept', 'money', normalizeTrackerAskConfirm),
		accepted('confirm none clears the step', 'none', normalizeTrackerAskConfirm),
		refused(
			'unknown confirm kind is refused',
			'other',
			normalizeTrackerAskConfirm,
			'confirm must be one of deploy, money, secret'
		),
		accepted('choice 2 resolves to the second option', '2', choose),
		refused('choice 0 is refused', 0, choose, choiceMessage),
		refused('choice 3 is refused', 3, choose, choiceMessage),
		refused('fractional choice is refused', 1.5, choose, choiceMessage),
		noOptions
	]);
});
