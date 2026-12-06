import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerPersonalName,
	trackerReminderName
} from '../../src/utils/projects-sessions/trackerReminderName';

test('Strips reminder labels while retaining the action', () => {
	const title = 'Weekly Personal Remind Sat 10:00: water the plants';
	const reminderName = trackerReminderName(title);
	const plainTitle = 'water the plants';
	const plainName = trackerReminderName(plainTitle);
	expect(reminderName).toBe('Water the plants');
	expect(plainName).toBe('Water the plants');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerReminderName',
			state: 'strips-reminder-labels-while-retaining-the-action',
			evidence: 'examples-cases',
			file: 'strips-reminder-labels-while-retaining-the-action.json'
		},
		[
			{
				name: 'weekly personal reminder action',
				input: { title },
				output: reminderName
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerReminderName',
			state: 'strips-reminder-labels-while-retaining-the-action',
			evidence: 'examples-cases',
			file: 'strips-reminder-labels-while-retaining-the-action.json'
		},
		[
			{
				name: 'title without a reminder prefix',
				input: { title: plainTitle },
				output: plainName
			}
		]
	);
});

test('Removes nested parenthetical asides', () => {
	const title = 'Reminder: water the plants (balcony (left side))';
	const reminderName = trackerReminderName(title);
	const personalName = trackerPersonalName(title);
	expect(reminderName).toBe('Water the plants (balcony (left side))');
	expect(personalName).toBe('Water the plants');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerReminderName',
			state: 'removes-nested-parenthetical-asides',
			evidence: 'examples-cases',
			file: 'removes-nested-parenthetical-asides.json'
		},
		[{ name: 'reminder title with nested aside', input: { title }, output: reminderName }]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerPersonalName',
			state: 'removes-nested-parenthetical-asides',
			evidence: 'examples-cases',
			file: 'removes-nested-parenthetical-asides.json'
		},
		[{ name: 'nested balcony aside', input: { title }, output: personalName }]
	);
});

test('Removes Chief of Staff notes and trailing punctuation', () => {
	const annotatedTitle = 'Reminder: check the parcel; CoS add the receipt';
	const annotatedReminderName = trackerReminderName(annotatedTitle);
	const annotatedName = trackerPersonalName(annotatedTitle);
	const punctuatedTitle = 'Reminder: feed the cat...';
	const punctuatedReminderName = trackerReminderName(punctuatedTitle);
	const punctuatedName = trackerPersonalName(punctuatedTitle);
	expect(annotatedReminderName).toBe('Check the parcel; CoS add the receipt');
	expect(annotatedName).toBe('Check the parcel');
	expect(punctuatedReminderName).toBe('Feed the cat...');
	expect(punctuatedName).toBe('Feed the cat');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerReminderName',
			state: 'removes-chief-of-staff-notes-and-trailing-punctuation',
			evidence: 'examples-cases',
			file: 'removes-chief-of-staff-notes-and-trailing-punctuation.json'
		},
		[
			{
				name: 'reminder title with Chief of Staff note',
				input: { title: annotatedTitle },
				output: annotatedReminderName
			},
			{
				name: 'reminder title with trailing punctuation',
				input: { title: punctuatedTitle },
				output: punctuatedReminderName
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerPersonalName',
			state: 'removes-chief-of-staff-notes-and-trailing-punctuation',
			evidence: 'examples-cases',
			file: 'removes-chief-of-staff-notes-and-trailing-punctuation.json'
		},
		[
			{
				name: 'Chief of Staff note',
				input: { title: annotatedTitle },
				output: annotatedName
			},
			{
				name: 'trailing punctuation',
				input: { title: punctuatedTitle },
				output: punctuatedName
			}
		]
	);
});

test('Uses a generic label when only an aside remains', () => {
	const title = 'Reminder: (no action)';
	const reminderName = trackerReminderName(title);
	const personalName = trackerPersonalName(title);
	expect(reminderName).toBe('(no action)');
	expect(personalName).toBe('Reminder');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerReminderName',
			state: 'uses-a-generic-label-when-only-an-aside-remains',
			evidence: 'examples-cases',
			file: 'uses-a-generic-label-when-only-an-aside-remains.json'
		},
		[{ name: 'reminder title containing only an aside', input: { title }, output: reminderName }]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-personal-reminder',
			symbol: 'trackerPersonalName',
			state: 'uses-a-generic-label-when-only-an-aside-remains',
			evidence: 'examples-cases',
			file: 'uses-a-generic-label-when-only-an-aside-remains.json'
		},
		[{ name: 'aside without an action', input: { title }, output: personalName }]
	);
});
