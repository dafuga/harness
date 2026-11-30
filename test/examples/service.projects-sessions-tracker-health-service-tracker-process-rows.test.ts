import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerProcessRows } from '../../src/services/projects-sessions/tracker-health-service/trackerProcessRows';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-process-rows';

test('Parses rows with day and minute elapsed times', () => {
	const output = '  123 1-02:03:04 /usr/bin/node server.js\n   45 05:06 tracker serve';
	const result = trackerProcessRows(output);

	expect(result).toEqual([
		{ pid: 123, ageMinutes: 1563, command: '/usr/bin/node server.js ' },
		{ pid: 45, ageMinutes: 5, command: 'tracker serve ' }
	]);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerProcessRows',
			state: 'parses-day-hour-and-minute-elapsed-times',
			evidence: 'examples-cases',
			file: 'parses-day-hour-and-minute-elapsed-times.json'
		},
		[
			{
				name: 'a day-prefixed elapsed time and a minute-only elapsed time both parse; commands keep one trailing space',
				input: { output },
				output: result
			}
		]
	);
});

test('Drops lines that are not process rows', () => {
	const output = 'garbage line\n\n  7 00:10:00 sleep 60';
	const result = trackerProcessRows(output);

	// Elapsed time is [[dd-]hh:]mm:ss, so 00:10:00 is ten minutes.
	expect(result).toEqual([{ pid: 7, ageMinutes: 10, command: 'sleep 60 ' }]);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerProcessRows',
			state: 'drops-lines-that-are-not-process-rows',
			evidence: 'examples-cases',
			file: 'drops-lines-that-are-not-process-rows.json'
		},
		[
			{
				name: 'non-matching and blank lines are dropped while a valid row is kept',
				input: { output },
				output: result
			}
		]
	);
});

test('Returns an empty list for empty output', () => {
	const result = trackerProcessRows('');

	expect(result).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerProcessRows',
			state: 'returns-empty-list-for-empty-output',
			evidence: 'examples-cases',
			file: 'returns-empty-list-for-empty-output.json'
		},
		[
			{
				name: 'empty process output yields no process rows',
				input: { output: '' },
				output: result
			}
		]
	);
});
