import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { HomeAskOption } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { orderedChoices } from '../../packages/reports/src/components/projects-sessions/hub-home/hubHomeChoices';

test('Produces no choices for an absent or empty list', () => {
	const absentInput = {};
	const emptyInput = { options: [] };
	const absentChoices = orderedChoices(absentInput);
	const emptyChoices = orderedChoices(emptyInput);
	expect(absentChoices).toEqual([]);
	expect(emptyChoices).toEqual([]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-choices',
			symbol: 'orderedChoices',
			state: 'produces-no-choices-for-an-absent-or-empty-list',
			evidence: 'examples-cases',
			file: 'produces-no-choices-for-an-absent-or-empty-list.json'
		},
		[
			{ name: 'agent without options', input: absentInput, output: absentChoices },
			{ name: 'agent with an empty options list', input: emptyInput, output: emptyChoices }
		]
	);
});

test('Moves the recommended option ahead of its neighbors', () => {
	const input = {
		options: [
			{ label: 'First', effect: 'first-effect' },
			{ label: 'Second', effect: 'second-effect', recommended: true },
			{ label: 'Third', effect: 'third-effect' }
		] satisfies HomeAskOption[]
	};
	const choices = orderedChoices(input);
	expect(choices).toEqual([
		{ number: 2, option: input.options[1] },
		{ number: 1, option: input.options[0] },
		{ number: 3, option: input.options[2] }
	]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-choices',
			symbol: 'orderedChoices',
			state: 'moves-the-recommended-option-ahead-of-its-neighbors',
			evidence: 'examples-cases',
			file: 'moves-the-recommended-option-ahead-of-its-neighbors.json'
		},
		[{ name: 'only the second of three choices is recommended', input, output: choices }]
	);
});

test('Preserves order inside both groups', () => {
	const options: HomeAskOption[] = [
		{ label: 'First', effect: 'first-effect', recommended: true },
		{ label: 'Second', effect: 'second-effect' },
		{ label: 'Third', effect: 'third-effect', recommended: true },
		{ label: 'Fourth', effect: 'fourth-effect' }
	];
	const originalOptions = options.map((option) => ({ ...option }));
	const input = { options };
	const choices = orderedChoices(input);
	expect(choices).toEqual([
		{ number: 1, option: options[0] },
		{ number: 3, option: options[2] },
		{ number: 2, option: options[1] },
		{ number: 4, option: options[3] }
	]);
	expect(options).toEqual(originalOptions);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-choices',
			symbol: 'orderedChoices',
			state: 'preserves-order-inside-both-groups',
			evidence: 'examples-cases',
			file: 'preserves-order-inside-both-groups.json'
		},
		[{ name: 'first and third choices recommended', input, output: choices }]
	);
});
