import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { clockMinutes } from '../../src/helpers/attention-timing/clockMinutes';

const unitId = 'helper.attention-timing-clock-minutes';
const evidence = 'examples-cases';

test('Converts HH:MM wall-clock text to minutes after midnight', () => {
	const inputs = ['00:00', '08:00', '22:30', '23:59'];
	const outputs = inputs.map(clockMinutes);
	expect(outputs).toEqual([0, 480, 1350, 1439]);
	recordExampleCases(
		{
			unitId,
			symbol: 'clockMinutes',
			state: 'turns-hh-mm-into-minutes-after-midnight',
			evidence,
			file: 'turns-hh-mm-into-minutes-after-midnight.json'
		},
		inputs.map((input, index) => ({
			name: `clockMinutes ${input}`,
			input: { clock: input },
			output: outputs[index]
		}))
	);
});

test('Accepts a single-digit hour', () => {
	const inputs = ['0:05', '9:30'];
	const outputs = inputs.map(clockMinutes);
	expect(outputs).toEqual([5, 570]);
	recordExampleCases(
		{
			unitId,
			symbol: 'clockMinutes',
			state: 'accepts-a-one-digit-hour',
			evidence,
			file: 'accepts-a-one-digit-hour.json'
		},
		inputs.map((input, index) => ({
			name: `clockMinutes ${input}`,
			input: { clock: input },
			output: outputs[index]
		}))
	);
});

test('Throws a RangeError naming the bad text', () => {
	const badValues = ['8am', '', '12:5', '12:345', '1200', ' 12:00', '12:00 ', '12-00', '123:00'];
	const cases: Array<{
		name: string;
		input: { clock: string };
		output: { name: string; message: string };
	}> = [];
	for (const bad of badValues) {
		const expected = new RangeError(`bad time "${bad}", expected HH:MM`);
		let actual: unknown;
		try {
			clockMinutes(bad);
		} catch (error) {
			actual = error;
		}
		expect(actual).toBeInstanceOf(RangeError);
		expect(actual).toEqual(expected);
		cases.push({
			name: `rejects ${JSON.stringify(bad)}`,
			input: { clock: bad },
			output: { name: 'RangeError', message: expected.message }
		});
	}
	let undefinedError: unknown;
	try {
		clockMinutes(undefined as unknown as string);
	} catch (error) {
		undefinedError = error;
	}
	expect(undefinedError).toBeInstanceOf(RangeError);
	expect(undefinedError).toEqual(new RangeError('bad time "undefined", expected HH:MM'));
	cases.push({
		name: 'rejects undefined',
		input: { clock: 'undefined' },
		output: { name: 'RangeError', message: 'bad time "undefined", expected HH:MM' }
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'clockMinutes',
			state: 'rejects-text-that-is-not-hh-mm',
			evidence,
			file: 'rejects-text-that-is-not-hh-mm.json'
		},
		cases
	);
});

test('Documents that a well-formed but impossible time is not rejected', () => {
	const inputs = ['24:00', '12:99'];
	const outputs = inputs.map(clockMinutes);
	expect(outputs).toEqual([1440, 819]);
	recordExampleCases(
		{
			unitId,
			symbol: 'clockMinutes',
			state: 'does-not-range-check-hours-or-minutes',
			evidence,
			file: 'does-not-range-check-hours-or-minutes.json'
		},
		inputs.map((input, index) => ({
			name: `clockMinutes ${input}`,
			input: { clock: input },
			output: outputs[index]
		}))
	);
});
