/// <reference types="@sveltejs/kit" />
/// <reference path="../../src/lib/development-tooling/routeTypes.d.ts" />
import { test } from 'vitest';
import { resolve } from '$app/paths';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';

test('Resolves a dynamic route ID with its required parameter', () => {
	const input = {
		routeId: '/native/[handoffId]',
		params: { handoffId: 'handoff-example' }
	} as const;
	const output = resolve(input.routeId, input.params);

	expect(output).toBe('/native/handoff-example');
	recordExampleCases(
		{
			unitId: 'hub.module.route-types-d',
			symbol: 'resolve',
			state: 'resolves-a-dynamic-route-id-with-its-required-parameter',
			evidence: 'examples-cases',
			file: 'resolves-a-dynamic-route-id-with-its-required-parameter.json'
		},
		[{ name: 'Native handoff route', input, output }]
	);
});
