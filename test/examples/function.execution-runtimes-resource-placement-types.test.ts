import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { defaultResourcePlacementPolicy } from '../../src/core/execution-runtimes/resourcePlacementTypes';

const expected = {
	staleAfterMs: 300000,
	keepFreeMiB: { shared: 4096, default: 2048 },
	busyIdleFraction: 0.25,
	cpuReservePercent: 10,
	memoryReservePercent: 10,
	minMemoryReserveMiB: 2048
};

test('the default placement policy has the Tracker values', () => {
	expect(defaultResourcePlacementPolicy).toStrictEqual(expected);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-resource-placement-types',
			symbol: 'defaultResourcePlacementPolicy',
			state: 'default-values',
			evidence: 'examples-cases',
			file: 'default-values.json'
		},
		[
			{
				name: 'default placement policy',
				input: {},
				output: defaultResourcePlacementPolicy
			}
		]
	);
});
