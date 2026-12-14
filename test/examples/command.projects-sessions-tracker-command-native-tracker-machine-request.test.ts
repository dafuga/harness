import { nativeTrackerMachineRequest } from '../../src/commands/projects-sessions/tracker-command/nativeTrackerMachineRequest';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const unitId = 'command.projects-sessions-tracker-command-native-tracker-machine-request';
const symbol = 'nativeTrackerMachineRequest';
const evidence = 'examples-cases';

test('Place becomes a GET /place request carrying the kind and needs-ram options', () => {
	const input = { command: 'place', names: [], values: { kind: 'gpu', 'needs-ram': '16' } };
	const output = nativeTrackerMachineRequest(input.command, input.names, input.values);
	expect(output).toEqual({ method: 'GET', path: '/place?kind=gpu&needs-ram=16' });
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'place-builds-get-with-kind-and-ram',
			file: 'place-builds-get-with-kind-and-ram.json'
		},
		[{ name: 'place with kind and memory requirement', input, output }]
	);
});

test('Place leaves out options that are not strings', () => {
	const input = {
		command: 'place',
		names: [],
		values: { kind: true, 'needs-ram': undefined, hours: '3' }
	};
	const output = nativeTrackerMachineRequest(input.command, input.names, input.values);
	expect(output).toEqual({ method: 'GET', path: '/place' });
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'place-ignores-boolean-and-missing-values',
			file: 'place-ignores-boolean-and-missing-values.json'
		},
		[{ name: 'place with non-string and unlisted options', input, output }]
	);
});

test('Place refuses a positional name', () => {
	const input = { command: 'place', names: ['box1'], values: {} };
	let output: { name: string; message: string } | undefined;
	expect(() => nativeTrackerMachineRequest(input.command, input.names, input.values)).toThrow(
		new TypeError('usage: tracker place [--kind K] [--needs-ram GB]')
	);
	try {
		nativeTrackerMachineRequest(input.command, input.names, input.values);
	} catch (error) {
		output = {
			name: error instanceof Error ? error.name : 'unknown',
			message: error instanceof Error ? error.message : String(error)
		};
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'place-with-a-name-is-a-usage-error',
			file: 'place-with-a-name-is-a-usage-error.json'
		},
		[{ name: 'place with a positional name', input, output }]
	);
});

test('Machines without a name is a GET /machines request', () => {
	const inputs = [
		{ command: 'machines', names: [], values: {} },
		{ command: 'machines', names: [], values: { kind: 'gpu' } }
	];
	const outputs = inputs.map((input) =>
		nativeTrackerMachineRequest(input.command, input.names, input.values)
	);
	expect(outputs).toEqual([
		{ method: 'GET', path: '/machines' },
		{ method: 'GET', path: '/machines' }
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'machines-without-name-lists-all',
			file: 'machines-without-name-lists-all.json'
		},
		inputs.map((input, index) => ({ name: 'list machines', input, output: outputs[index] }))
	);
});

test('A named machine is URL-encoded and may carry hours', () => {
	const inputs = [
		{ command: 'machines', names: ['box 1/a'], values: { hours: '24' } },
		{ command: 'machines', names: ['mac'], values: {} }
	];
	const outputs = inputs.map((input) =>
		nativeTrackerMachineRequest(input.command, input.names, input.values)
	);
	expect(outputs).toEqual([
		{ method: 'GET', path: '/machines/box%201%2Fa?hours=24' },
		{ method: 'GET', path: '/machines/mac' }
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'machines-named-encodes-name-and-hours',
			file: 'machines-named-encodes-name-and-hours.json'
		},
		inputs.map((input, index) => ({ name: 'get named machine', input, output: outputs[index] }))
	);
});

test('Machines refuses extra words and hours without a name', () => {
	const inputs = [
		{ command: 'machines', names: ['a', 'b'], values: {} },
		{ command: 'machines', names: [], values: { hours: '6' } },
		{ command: 'machines', names: [], values: { hours: true } }
	];
	const outputs = inputs.map((input) => {
		try {
			nativeTrackerMachineRequest(input.command, input.names, input.values);
			return { name: 'no error', message: '' };
		} catch (error) {
			return {
				name: error instanceof Error ? error.name : 'unknown',
				message: error instanceof Error ? error.message : String(error)
			};
		}
	});
	const message = 'usage: tracker machines [name [--hours N]]';
	expect(outputs).toEqual(inputs.map(() => ({ name: 'TypeError', message })));
	inputs.forEach((input) =>
		expect(() => nativeTrackerMachineRequest(input.command, input.names, input.values)).toThrow(
			new TypeError(message)
		)
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'machines-bad-shapes-are-usage-errors',
			file: 'machines-bad-shapes-are-usage-errors.json'
		},
		inputs.map((input, index) => ({
			name: 'reject invalid machines arguments',
			input,
			output: outputs[index]
		}))
	);
});

test('Any other command is left for other handlers', () => {
	const inputs = [
		{ command: 'status', names: [], values: {} },
		{ command: 'list', names: ['x', 'y'], values: { hours: '1' } }
	];
	const outputs = inputs.map((input) =>
		nativeTrackerMachineRequest(input.command, input.names, input.values)
	);
	expect(outputs).toEqual([undefined, undefined]);
	const cases = inputs.map((input, index) => ({
		name: 'leave unrelated command to other handlers',
		input,
		output: { isUndefined: outputs[index] === undefined }
	}));
	expect(cases.map((example) => example.output.isUndefined)).toEqual([true, true]);
	recordExampleCases(
		{
			unitId,
			symbol,
			evidence,
			state: 'other-commands-return-undefined',
			file: 'other-commands-return-undefined.json'
		},
		cases
	);
});
