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
const record = (symbol: string, state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);

function errorResult(run: () => unknown): { name: string; message: string; status?: number } {
	try {
		run();
	} catch (error) {
		if (error instanceof Error) {
			return {
				name: error.name,
				message: error.message,
				...('status' in error && typeof error.status === 'number' ? { status: error.status } : {})
			};
		}
	}
	return { name: 'NoError', message: '' };
}

test('Stores trimmed options with one recommendation', () => {
	const input = JSON.stringify([
		{ label: ' Ship ', effect: ' Deploy now ', recommended: true },
		{ label: 'Wait' }
	]);
	const text = normalizeTrackerAskOptions(input);
	const decoded = trackerAskOptions(text);
	expect(text).toBe(
		'[{"label":"Ship","effect":"Deploy now","recommended":true},{"label":"Wait","effect":""}]'
	);
	expect(decoded).toEqual([
		{ label: 'Ship', effect: 'Deploy now', recommended: true },
		{ label: 'Wait', effect: '' }
	]);
	const state = 'stores-trimmed-options-with-one-recommendation';
	record('normalizeTrackerAskOptions', state, [
		{ name: 'normalizes trimmed option labels and effects', input, output: text }
	]);
	record('trackerAskOptions', state, [
		{ name: 'decodes the normalized option text', input: text, output: decoded }
	]);
});

test('Clears empty options and reads bad text as none', () => {
	const cleared = [
		normalizeTrackerAskOptions(null),
		normalizeTrackerAskOptions(''),
		normalizeTrackerAskOptions(undefined)
	];
	const unreadable = [trackerAskOptions(null), trackerAskOptions('not json')];
	const confirms = [normalizeTrackerAskConfirm('none'), normalizeTrackerAskConfirm('deploy')];
	const word = trackerAskOptionFromWord('Ship=Deploy now');
	expect(cleared).toEqual([null, null, null]);
	expect(unreadable).toEqual([[], []]);
	expect(confirms).toEqual([null, 'deploy']);
	expect(word).toEqual({ label: 'Ship', effect: 'Deploy now' });
	const state = 'clears-empty-options-and-reads-bad-text-as-none';
	record('normalizeTrackerAskOptions', state, [
		{
			name: 'clears null empty and undefined inputs',
			input: [null, '', 'undefined'],
			output: cleared
		}
	]);
	record('trackerAskOptions', state, [
		{
			name: 'reads absent or malformed stored text as no options',
			input: [null, 'not json'],
			output: unreadable
		}
	]);
	record('normalizeTrackerAskConfirm', state, [
		{
			name: 'clears none and accepts deploy confirmation',
			input: ['none', 'deploy'],
			output: confirms
		}
	]);
	record('trackerAskOptionFromWord', state, [
		{ name: 'splits and trims label and effect', input: 'Ship=Deploy now', output: word }
	]);
});

test('Rejects wrong counts, duplicates and Other', () => {
	const failures = [
		errorResult(() => normalizeTrackerAskOptions('[{"label":"Ship"}]')),
		errorResult(() => normalizeTrackerAskOptions('[{"label":"Ship"},{"label":"ship"}]')),
		errorResult(() => normalizeTrackerAskOptions('[{"label":"Ship"},{"label":"Other ideas"}]')),
		errorResult(() =>
			normalizeTrackerAskOptions(
				'[{"label":"Ship","recommended":true},{"label":"Wait","recommended":true}]'
			)
		),
		errorResult(() => normalizeTrackerAskConfirm('maybe'))
	];
	expect(failures).toEqual([
		{ name: 'Error', message: 'options need 2 to 4 choices', status: 400 },
		{ name: 'Error', message: 'option labels must be distinct', status: 400 },
		{
			name: 'Error',
			message: '"Other" is always offered for a written answer; do not add it',
			status: 400
		},
		{ name: 'Error', message: 'mark at most one option as recommended', status: 400 },
		{ name: 'Error', message: 'confirm must be one of deploy, money, secret', status: 400 }
	]);
	const state = 'rejects-wrong-counts-duplicates-and-other';
	record('normalizeTrackerAskOptions', state, [
		{ name: 'rejects too few options', input: '[{"label":"Ship"}]', output: failures[0] },
		{
			name: 'rejects duplicate labels ignoring case',
			input: '[{"label":"Ship"},{"label":"ship"}]',
			output: failures[1]
		},
		{
			name: 'rejects labels reserved for written answers',
			input: '[{"label":"Ship"},{"label":"Other ideas"}]',
			output: failures[2]
		},
		{
			name: 'rejects multiple recommendations',
			input: '[{"label":"Ship","recommended":true},{"label":"Wait","recommended":true}]',
			output: failures[3]
		}
	]);
	record('normalizeTrackerAskConfirm', state, [
		{ name: 'rejects an unsupported confirmation kind', input: 'maybe', output: failures[4] }
	]);
});

test('Resolves a one-based choice against stored options', () => {
	const stored = normalizeTrackerAskOptions(
		JSON.stringify([
			{ label: ' Ship ', effect: ' Deploy now ', recommended: true },
			{ label: 'Wait' }
		])
	);
	const selected = chosenTrackerAskOption(stored, '2');
	const tooHigh = errorResult(() => chosenTrackerAskOption(stored, 3));
	const absent = errorResult(() => chosenTrackerAskOption(null, 1));
	expect(selected).toEqual({ index: 1, option: { label: 'Wait', effect: '' } });
	expect(tooHigh).toMatchObject({ message: 'option must be 1 to 2', status: 400 });
	expect(absent).toEqual({ name: 'Error', message: 'this ask has no options', status: 409 });
	const state = 'resolves-a-one-based-choice-against-stored-options';
	record('chosenTrackerAskOption', state, [
		{ name: 'selects the second stored choice', input: { stored, choice: '2' }, output: selected },
		{
			name: 'rejects a choice beyond the stored options',
			input: { stored, choice: 3 },
			output: tooHigh
		},
		{
			name: 'rejects selection when no options are stored',
			input: { stored: null, choice: 1 },
			output: absent
		}
	]);
});
