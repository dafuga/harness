import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { defaultResourcePlacementPolicy } from '../../src/core/execution-runtimes/resourcePlacementTypes';

const trackerDefaults = {
	staleAfterMs: 300000,
	keepFreeMiB: { shared: 4096, default: 2048 },
	busyIdleFraction: 0.25,
	cpuReservePercent: 10,
	memoryReservePercent: 10,
	minMemoryReserveMiB: 2048
};

test('default placement policy has the Tracker values', () => {
	expect(defaultResourcePlacementPolicy).toStrictEqual(trackerDefaults);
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
				name: 'exported default policy matches Tracker values',
				input: { export: 'defaultResourcePlacementPolicy' },
				output: trackerDefaults
			}
		]
	);
});
