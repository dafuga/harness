import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { designDirections } from '../../packages/desktop/src/utils/planning-collaboration/plan-design/designDirections';

const directState = 'starts-with-the-most-direct-interpretation';
const zeroState = 'returns-no-directions-when-count-is-zero';
const boundsState = 'bounds-the-request-to-the-listed-directions';

test('Starts with the most direct interpretation', () => {
	const oneDirection = designDirections(1);
	const firstThree = designDirections(3);
	expect(oneDirection[0]).toBe('Follow the proposal most directly, as its plainest reading.');
	expect(firstThree).toEqual([
		'Follow the proposal most directly, as its plainest reading.',
		'Show more at once: a dense, information-first layout.',
		'Give room: fewer, larger elements and generous spacing.'
	]);
	recordExampleCases(
		{
			unitId: 'desktop.function.design-directions',
			symbol: 'designDirections',
			state: directState,
			evidence: 'examples-cases',
			file: `${directState}.json`
		},
		[
			{
				name: 'one direction starts with the plainest reading',
				input: { count: 1 },
				output: oneDirection
			},
			{
				name: 'the first three follow direct, information-first, and generous-spacing order',
				input: { count: 3 },
				output: firstThree
			}
		]
	);
});

test('Returns no directions when count is zero', () => {
	const output = designDirections(0);
	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId: 'desktop.function.design-directions',
			symbol: 'designDirections',
			state: zeroState,
			evidence: 'examples-cases',
			file: `${zeroState}.json`
		},
		[{ name: 'zero count returns an empty list', input: { count: 0 }, output }]
	);
});

test('Bounds the request to the listed directions', () => {
	const allDirections = designDirections(20);
	const firstTwo = designDirections(2);
	expect(allDirections).toHaveLength(10);
	expect(new Set(allDirections).size).toBe(10);
	expect(allDirections[0]).toBe('Follow the proposal most directly, as its plainest reading.');
	expect(allDirections[9]).toBe('Arrange for the narrowest screen first, then let it widen.');
	expect(firstTwo).toEqual(allDirections.slice(0, 2));
	recordExampleCases(
		{
			unitId: 'desktop.function.design-directions',
			symbol: 'designDirections',
			state: boundsState,
			evidence: 'examples-cases',
			file: `${boundsState}.json`
		},
		[
			{
				name: 'large count returns ten distinct ordered directions',
				input: { count: 20 },
				output: allDirections
			},
			{ name: 'count two returns the matching prefix', input: { count: 2 }, output: firstTwo }
		]
	);
});
