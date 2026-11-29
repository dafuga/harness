import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerReminderGroup,
	trackerUpcomingReminder
} from '../../src/utils/projects-sessions/trackerUpcomingReminder';

const recorded = {
	unitId: 'function.projects-sessions-tracker-upcoming-reminder',
	symbol: 'trackerUpcomingReminder',
	evidence: 'examples-cases'
};
const now = Date.parse('2026-11-29T12:00:00Z');

test('Lists a coming work reminder at its remind time', () => {
	const item = {
		kind: 'reminder',
		status: 'open',
		title: 'Call bank',
		remindAt: '2026-12-01T09:00:00.000Z'
	};
	const output = trackerUpcomingReminder(item, now);
	expect(output).toEqual({
		at: '2026-12-01T09:00:00.000Z',
		repeats: null,
		group: 'work'
	});
	recordExampleCases(
		{
			...recorded,
			state: 'lists-a-coming-work-reminder-at-its-remind-time',
			file: 'lists-a-coming-work-reminder-at-its-remind-time.json'
		},
		[{ name: 'coming work reminder', input: { item, now }, output }]
	);
});

test('Lists a personal all-day due at the end of the Lisbon day', () => {
	const item = { agent: 'family', status: 'open', title: 'Dentist', due: '2026-12-02' };
	const output = trackerUpcomingReminder(item, now);
	expect(output).toEqual({
		at: '2026-12-02T23:59:00.000Z',
		repeats: null,
		group: 'personal',
		due: '2026-12-02T23:59:00.000Z',
		allDay: true
	});
	recordExampleCases(
		{
			...recorded,
			state: 'lists-a-personal-all-day-due-at-end-of-lisbon-day',
			file: 'lists-a-personal-all-day-due-at-end-of-lisbon-day.json'
		},
		[{ name: 'personal all-day due', input: { item, now }, output }]
	);
});

test('Omits items beyond the horizon or not for Daniel', () => {
	const beyondHorizon = { kind: 'reminder', due: '2027-01-15T09:00:00.000Z' };
	const completed = {
		kind: 'reminder',
		status: 'done',
		remindAt: '2026-12-01T09:00:00.000Z'
	};
	const otherOwner = {
		owner: 'bot',
		status: 'open',
		title: 'Ship build',
		due: '2026-12-01T09:00:00.000Z'
	};
	const omitted = [
		trackerUpcomingReminder(beyondHorizon, now),
		trackerUpcomingReminder(completed, now),
		trackerUpcomingReminder(otherOwner, now)
	];
	omitted.forEach((output) => expect(output).toBeUndefined());
	const danielItem = {
		owner: 'Daniel',
		status: 'open',
		title: 'Ship build',
		due: '2026-12-01T09:00:00.000Z'
	};
	const autoLaunchItem = { ...danielItem, autoLaunch: true };
	const group = trackerReminderGroup(autoLaunchItem);
	expect(group).toBeUndefined();
	recordExampleCases(
		{
			...recorded,
			state: 'omits-items-beyond-horizon-or-not-for-daniel',
			file: 'omits-items-beyond-horizon-or-not-for-daniel.json'
		},
		[
			{
				name: 'beyond horizon',
				input: { item: beyondHorizon, now },
				output: { present: omitted[0] !== undefined }
			},
			{
				name: 'completed reminder',
				input: { item: completed, now },
				output: { present: omitted[1] !== undefined }
			},
			{
				name: 'other owner',
				input: { item: otherOwner, now },
				output: { present: omitted[2] !== undefined }
			}
		]
	);
	recordExampleCases(
		{
			...recorded,
			symbol: 'trackerReminderGroup',
			state: 'omits-items-beyond-horizon-or-not-for-daniel',
			file: 'omits-items-beyond-horizon-or-not-for-daniel.json'
		},
		[
			{
				name: 'auto-launched Daniel item',
				input: { item: autoLaunchItem },
				output: { present: group !== undefined }
			}
		]
	);
});
