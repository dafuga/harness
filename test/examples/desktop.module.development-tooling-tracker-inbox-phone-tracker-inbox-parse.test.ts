import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	parseHeader,
	parseHeaders
} from '../../packages/desktop/src/lib/development-tooling/tracker-inbox/phoneTrackerInboxParse';

const unitId = 'desktop.module.development-tooling-tracker-inbox-phone-tracker-inbox-parse';

test('Parses a complete header with a work reminder', () => {
	const input = {
		id: 'a1',
		title: 'Pay rent',
		project: 'harness',
		status: 'open',
		stage: 'design',
		updatedAt: '2026-11-29T10:00:00Z',
		dueAt: null,
		reminder: { at: '2026-11-30T09:00:00Z', group: 'work', allDay: true }
	};
	const output = parseHeader(input);
	expect(output).toEqual({
		id: 'a1',
		title: 'Pay rent',
		project: 'harness',
		status: 'open',
		stage: 'design',
		updatedAt: '2026-11-29T10:00:00Z',
		dueAt: null,
		reminder: { at: '2026-11-30T09:00:00Z', repeats: null, group: 'work', allDay: true }
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'parseHeader',
			state: 'parses-a-complete-header-with-a-work-reminder',
			evidence: 'examples-cases',
			file: 'parses-a-complete-header-with-a-work-reminder.json'
		},
		[{ name: 'complete header with work reminder', input, output }]
	);
});

test('Drops an invalid stage and reminder and nulls missing times', () => {
	const input = {
		id: 'a1',
		title: 'T',
		project: 'p',
		status: 'open',
		stage: 'nope',
		reminder: { at: 'not a date' }
	};
	const output = parseHeader(input);
	expect(output).toEqual({
		id: 'a1',
		title: 'T',
		project: 'p',
		status: 'open',
		updatedAt: null,
		dueAt: null
	});
	expect(output).not.toHaveProperty('stage');
	expect(output).not.toHaveProperty('reminder');
	recordExampleCases(
		{
			unitId,
			symbol: 'parseHeader',
			state: 'drops-an-invalid-stage-and-reminder-and-nulls-missing-times',
			evidence: 'examples-cases',
			file: 'drops-an-invalid-stage-and-reminder-and-nulls-missing-times.json'
		},
		[{ name: 'invalid stage and unparseable reminder', input, output }]
	);
});

test('Returns null for a missing required field or non-object', () => {
	const missingProject = { id: 'a1', title: 'T', status: 'open' };
	const headerList = [{ id: 'a1', title: 'T', project: 'p', status: 'open' }, { id: 'b' }];
	const missingOutput = parseHeader(missingProject);
	const arrayOutput = parseHeader([]);
	const nullOutput = parseHeader(null);
	const listOutput = parseHeaders(headerList);
	const stringOutput = parseHeaders('x');
	expect(missingOutput).toBeNull();
	expect(arrayOutput).toBeNull();
	expect(nullOutput).toBeNull();
	expect(listOutput).toHaveLength(1);
	expect(stringOutput).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'parseHeader',
			state: 'returns-null-for-a-missing-required-field-or-non-object',
			evidence: 'examples-cases',
			file: 'returns-null-for-a-missing-required-field-or-non-object.json'
		},
		[
			{ name: 'parseHeader: missing project', input: missingProject, output: missingOutput },
			{ name: 'parseHeader: array input', input: [], output: arrayOutput },
			{ name: 'parseHeader: null input', input: null, output: nullOutput },
			{ name: 'parseHeaders: keeps valid entry only', input: headerList, output: listOutput },
			{ name: 'parseHeaders: string input', input: 'x', output: stringOutput }
		]
	);
});
