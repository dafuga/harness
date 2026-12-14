import { expect, test } from 'vitest';
import {
	buildMockSwitch,
	paidCallRefusal
} from '../../../src/utils/agents-providers/buildMockSwitch';

test('the switch is on when --mock is asked or HARNESS_BUILD_MOCK=1, and off otherwise', () => {
	expect(buildMockSwitch(true, {})).toBe(true);
	expect(buildMockSwitch(undefined, { HARNESS_BUILD_MOCK: '1' })).toBe(true);
	expect(buildMockSwitch(false, { HARNESS_BUILD_MOCK: '0' })).toBe(false);
	expect(buildMockSwitch(undefined, { NODE_ENV: 'production' })).toBe(false);
});

test('mock mode is refused in production', () => {
	for (const env of [
		{ NODE_ENV: 'production' },
		{ HARNESS_ENVIRONMENT: 'production' },
		{ HARNESS_HUB_ENV: 'production', HARNESS_BUILD_MOCK: '1' }
	])
		expect(() => buildMockSwitch(true, env)).toThrow(/MOCK mode is refused in production/);
});

test('every provider command is refused while the switch is on', () => {
	const on = { HARNESS_BUILD_MOCK: '1' };
	expect(paidCallRefusal(['/usr/local/bin/claude', '-p'], on)).toMatch(
		/^MOCK mode refused a paid claude call/
	);
	expect(paidCallRefusal(['codex', 'exec'], on)).toMatch(/paid codex call/);
	expect(paidCallRefusal(['claude', '-p'], {})).toBeUndefined();
});
