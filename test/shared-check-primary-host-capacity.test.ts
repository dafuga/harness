import { expect, test } from 'vitest';
import { parseTrackerPlacement } from '../scripts/shared-checks/checkPrimaryHostCapacity';

test('parses valid placement JSON and rejects malformed payloads safely', () => {
	const valid = { kind: 'build', ranked: [{ node: 'dcnuc3', status: 'ok', fits: true }] };
	expect(parseTrackerPlacement(JSON.stringify(valid))).toEqual(valid);
	expect(parseTrackerPlacement('not json')).toBeUndefined();
	expect(parseTrackerPlacement('{}')).toBeUndefined();
	expect(parseTrackerPlacement('null')).toBeUndefined();
});
