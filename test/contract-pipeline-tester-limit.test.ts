import { expect, test } from 'vitest';
import { testerLimitMs } from '../scripts/contract-pipeline/stepTester';

test('one tester run is held to 60 seconds unless the environment names another limit', () => {
	expect(testerLimitMs({})).toBe(60_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: '20' })).toBe(20_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: 'soon' })).toBe(60_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: '0' })).toBe(60_000);
});
