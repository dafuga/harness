import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	reminderNextTime,
	snoozeChoices
} from '../../packages/reports/src/lib/projects-sessions/hub-home/reminderTimes';

const unitId = 'reports.module.projects-sessions-hub-home-reminder-times';

test('Labels a future reminder and distinct deadline', () => {
	const now = Date.parse('2026-01-10T08:00:00Z');
	const reminder = {
		at: '2026-01-10T10:00:00Z',
		due: '2026-01-11T11:00:00Z'
	};
	const output = reminderNextTime(reminder, now);

	expect(output).toEqual({
		due: false,
		label: 'Today 10:00',
		tone: 'today',
		when: 'Today 10:00',
		deadline: 'Due Tomorrow 11:00'
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'reminderNextTime',
			state: 'labels-a-future-reminder-and-distinct-deadline',
			evidence: 'examples-cases',
			file: 'labels-a-future-reminder-and-distinct-deadline.json'
		},
		[{ name: 'future reminder with next-day deadline', input: { reminder, now }, output }]
	);
});

test('Marks an exact due instant overdue', () => {
	const now = Date.parse('2026-01-10T08:00:00Z');
	const reminder = { at: '2026-01-10T08:00:00Z', due: '2026-01-10T08:00:00Z' };
	const output = reminderNextTime(reminder, now);

	expect(output).toEqual({
		due: true,
		label: 'Due now',
		tone: 'now',
		when: 'Due Today 08:00',
		deadline: null
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'reminderNextTime',
			state: 'marks-an-exact-due-instant-overdue',
			evidence: 'examples-cases',
			file: 'marks-an-exact-due-instant-overdue.json'
		},
		[{ name: 'reminder at its exact due instant', input: { reminder, now }, output }]
	);
});

test('Omits time from a future all-day deadline', () => {
	const now = Date.parse('2026-01-10T08:00:00Z');
	const reminder = {
		at: '2026-01-11T08:00:00Z',
		due: '2026-01-11T08:00:00Z',
		allDay: true as const
	};
	const output = reminderNextTime(reminder, now);

	expect(output).toEqual({
		due: false,
		label: 'Due Tomorrow',
		tone: 'later',
		when: 'Due Tomorrow',
		deadline: null
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'reminderNextTime',
			state: 'omits-time-from-a-future-all-day-deadline',
			evidence: 'examples-cases',
			file: 'omits-time-from-a-future-all-day-deadline.json'
		},
		[{ name: 'future all-day deadline', input: { reminder, now }, output }]
	);
});

test('Snoozes to Lisbon mornings across DST', () => {
	const now = Date.parse('2026-03-28T12:00:00Z');
	const output = snoozeChoices(now);

	expect(output).toEqual([
		{ label: 'Tomorrow 09:00', until: '2026-03-29T08:00:00.000Z' },
		{ label: 'Next week', until: '2026-04-04T08:00:00.000Z' }
	]);
	recordExampleCases(
		{
			unitId,
			symbol: 'reminderNextTime',
			state: 'snoozes-to-lisbon-mornings-across-dst',
			evidence: 'examples-cases',
			file: 'snoozes-to-lisbon-mornings-across-dst.json'
		},
		[{ name: 'DST transition snooze choices', input: { now }, output }]
	);
});
