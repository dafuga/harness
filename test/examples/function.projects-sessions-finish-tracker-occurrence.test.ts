import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	finishTrackerOccurrence,
	finishTrackerReminder,
	nextTrackerReminder
} from '../../src/utils/projects-sessions/finishTrackerOccurrence';

const unitId = 'function.projects-sessions-finish-tracker-occurrence';
const evidence = 'examples-cases';
const stateFile = (state: string) => ({ unitId, state, evidence, file: `${state}.json` });
const context = (now: number) => ({ node: 'worker-a', now, candidates: [] });
const errorResult = (operation: () => unknown) => {
	try {
		operation();
	} catch (error) {
		const message = error instanceof Error ? error.message : null;
		const status =
			typeof error === 'object' &&
			error !== null &&
			'status' in error &&
			typeof error.status === 'number'
				? error.status
				: null;
		return {
			message,
			status
		};
	}
	return { message: null, status: null };
};

test('Records a successful occurrence and reopens active work', () => {
	const now = Date.parse('2026-11-29T10:00:00Z');
	const occurrence = '2026-11-28T10:00:00Z';
	const normalizedOccurrence = '2026-11-28T10:00:00.000Z';
	const item = {
		id: 'job-1',
		title: 'Daily report',
		status: 'in_progress',
		occurrence,
		every: '@daily',
		every_tz: 'UTC'
	};
	const body = { occurrence, by: 'synthetic-actor', note: 'Report sent' };
	const output = finishTrackerOccurrence(item, body, context(now));
	expect(output).toEqual({
		fields: {
			last_result: {
				occurrence: normalizedOccurrence,
				status: 'done',
				at: '2026-11-29T10:00:00.000Z',
				by: 'synthetic-actor',
				note: 'Report sent'
			},
			status: 'open'
		},
		appendNote: 'occurrence 2026-11-28 10:00 done: Report sent'
	});
	recordExampleCases(
		{
			...stateFile('records-a-successful-occurrence-and-reopens-active-work'),
			symbol: 'finishTrackerOccurrence'
		},
		[{ name: 'successful daily occurrence', input: { item, body, context: context(now) }, output }]
	);
});

test('Records a failed occurrence with a note', () => {
	const now = Date.parse('2026-11-29T10:00:00Z');
	const occurrence = '2026-11-28T10:00:00Z';
	const normalizedOccurrence = '2026-11-28T10:00:00.000Z';
	const item = {
		id: 'job-2',
		title: 'Daily report',
		status: 'open',
		occurrence,
		every: '@daily',
		every_tz: 'UTC'
	};
	const body = { occurrence, failed: true, note: 'Source unavailable' };
	const output = finishTrackerOccurrence(item, body, context(now));
	expect(output.fields.last_result).toEqual({
		occurrence: normalizedOccurrence,
		status: 'failed',
		at: '2026-11-29T10:00:00.000Z',
		by: 'worker-a',
		note: 'Source unavailable'
	});
	expect(output.appendNote).toBe('occurrence 2026-11-28 10:00 failed: Source unavailable');
	expect(output.fields).not.toHaveProperty('status');
	recordExampleCases(
		{ ...stateFile('records-a-failed-occurrence-with-a-note'), symbol: 'finishTrackerOccurrence' },
		[
			{
				name: 'failed occurrence preserves open status',
				input: { item, body, context: context(now) },
				output
			}
		]
	);
});

test('Advances a repeating reminder from its armed time', () => {
	const now = Date.parse('2026-11-29T10:00:00Z');
	const armed = '2026-11-29T09:00:00.000Z';
	const next = nextTrackerReminder('@daily', 'UTC', now);
	expect(next).toBe('2026-11-30T00:00:00.000Z');
	recordExampleCases(
		{
			...stateFile('advances-a-repeating-reminder-from-its-armed-time'),
			symbol: 'nextTrackerReminder'
		},
		[
			{
				name: 'daily after now',
				input: { every: '@daily', timeZone: 'UTC', after: now },
				output: next
			}
		]
	);

	const item = {
		id: 'reminder-1',
		title: 'Daily check',
		status: 'open',
		remind_at: armed,
		every: '@daily',
		every_tz: 'UTC'
	};
	const body = { occurrence: armed, note: 'Checked' };
	const output = finishTrackerReminder(item, body, context(now));
	expect(output.fields.remind_at).toBe(next);
	expect(output.appendNote).toBe('reminder done; next 2026-11-30 00:00 UTC: Checked');
	recordExampleCases(
		{
			...stateFile('advances-a-repeating-reminder-from-its-armed-time'),
			symbol: 'finishTrackerReminder'
		},
		[{ name: 'arms next daily reminder', input: { item, body, context: context(now) }, output }]
	);

	const mismatch = errorResult(() =>
		finishTrackerReminder(item, { occurrence: '2026-11-28T09:00:00Z' }, context(now))
	);
	expect(mismatch).toEqual({
		message: 'this reminder has already moved to another time',
		status: 409
	});
	recordExampleCases(
		{
			...stateFile('advances-a-repeating-reminder-from-its-armed-time'),
			symbol: 'finishTrackerReminder'
		},
		[
			{
				name: 'mismatched occurrence conflict',
				input: { item, body: { occurrence: '2026-11-28T09:00:00Z' }, context: context(now) },
				output: mismatch
			}
		]
	);
});
