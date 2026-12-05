import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerProcessRows } from '../../src/services/projects-sessions/tracker-health-service/trackerProcessRows';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-process-rows';
const symbol = 'trackerProcessRows';

test('Parses minute, hour and day elapsed formats', () => {
	const output = '  12 05:07 node a.js\n 13 01:02:59 sh\n14 1-02:03:04 /bin/x -y\n';
	const rows = trackerProcessRows(output);
	const expected = [
		{ pid: 12, ageMinutes: 5, command: 'node a.js ' },
		{ pid: 13, ageMinutes: 62, command: 'sh ' },
		{ pid: 14, ageMinutes: 1563, command: '/bin/x -y ' }
	];
	expect(rows).toEqual(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'formats',
			evidence: 'examples-cases',
			file: 'formats.json'
		},
		[
			{
				name: 'minute elapsed format',
				input: { output: '  12 05:07 node a.js' },
				output: expected[0]
			},
			{ name: 'hour elapsed format', input: { output: ' 13 01:02:59 sh' }, output: expected[1] },
			{
				name: 'day elapsed format',
				input: { output: '14 1-02:03:04 /bin/x -y' },
				output: expected[2]
			}
		]
	);
});

test('Skips lines that do not match', () => {
	const empty = trackerProcessRows('');
	const mixed = trackerProcessRows('PID ELAPSED COMMAND\nabc\n 5 00:00 z');
	const expected = [{ pid: 5, ageMinutes: 0, command: 'z ' }];
	expect(empty).toEqual([]);
	expect(mixed).toEqual(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'skips-bad',
			evidence: 'examples-cases',
			file: 'skips-bad.json'
		},
		[
			{ name: 'empty output yields no rows', input: { output: '' }, output: empty },
			{
				name: 'header and malformed lines are skipped',
				input: { output: 'PID ELAPSED COMMAND\nabc\n 5 00:00 z' },
				output: mixed
			}
		]
	);
});
