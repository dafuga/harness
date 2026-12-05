import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerProcessRows } from '../../src/services/projects-sessions/tracker-health-service/trackerProcessRows';

const unit = {
	unitId: 'service.projects-sessions-tracker-health-service-tracker-process-rows',
	symbol: 'trackerProcessRows',
	evidence: 'examples-cases'
};

test('formats parses minute, hour and day elapsed formats', () => {
	const input = '  12 05:07 node a.js\n 13 01:02:59 sh\n14 1-02:03:04 /bin/x -y\n';
	const output = [
		{ pid: 12, ageMinutes: 5, command: 'node a.js ' },
		{ pid: 13, ageMinutes: 62, command: 'sh ' },
		{ pid: 14, ageMinutes: 1563, command: '/bin/x -y ' }
	];
	expect(trackerProcessRows(input)).toEqual(output);
	recordExampleCases({ ...unit, state: 'formats', file: 'formats.json' }, [
		{ name: 'minute, hour and day elapsed rows', input, output }
	]);
});

test('skips-bad skips lines that do not match', () => {
	const emptyInput = '';
	const emptyOutput: unknown[] = [];
	const mixedInput = 'PID ELAPSED COMMAND\nabc\n 5 00:00 z';
	const mixedOutput = [{ pid: 5, ageMinutes: 0, command: 'z ' }];
	expect(trackerProcessRows(emptyInput)).toEqual(emptyOutput);
	expect(trackerProcessRows(mixedInput)).toEqual(mixedOutput);
	recordExampleCases({ ...unit, state: 'skips-bad', file: 'skips-bad.json' }, [
		{ name: 'empty output yields no rows', input: emptyInput, output: emptyOutput },
		{ name: 'header and malformed lines are skipped', input: mixedInput, output: mixedOutput }
	]);
});
