import { test } from 'vitest';
import { listHomeReminders } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeReminders';
import type { TrackerItemRecord } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'reports.module.projects-sessions-hub-home-home-reminders';
const symbol = 'listHomeReminders';
const now = Date.parse('2025-01-01T00:00:00.000Z');

function reminder(id: string, values: Partial<TrackerItemRecord> = {}): TrackerItemRecord {
	return {
		id,
		title: 'Reminder: review the report',
		status: 'open',
		updated_at: '2024-12-31T12:00:00.000Z',
		due: '2025-01-04T10:00:00.000Z',
		...values
	};
}

test('Includes open personal and work reminders', () => {
	const items = [
		reminder('personal-1', { agent: 'personal-daniel', title: 'Call the doctor' }),
		reminder('work-1', {
			agent: 'reports',
			project: 'quarterly-report',
			kind: 'reminder',
			title: 'Reminder: review the report'
		})
	];
	const output = listHomeReminders(items, now);

	expect(output).toHaveLength(2);
	expect(output).toMatchObject([
		{
			group: 'personal',
			itemId: 'personal-1',
			title: 'Call the doctor',
			at: '2025-01-04T10:00:00.000Z',
			project: null
		},
		{
			group: 'work',
			itemId: 'work-1',
			title: 'Review the report',
			at: '2025-01-04T10:00:00.000Z',
			project: 'quarterly-report'
		}
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'includes-open-personal-and-work-reminders',
			evidence: 'examples-cases',
			file: 'includes-open-personal-and-work-reminders.json'
		},
		[{ name: 'lists eligible personal and work reminders', input: { items, now }, output }]
	);
});

test('Drops ineligible rows and distant reminders', () => {
	const items = [
		reminder('done', { status: 'done', agent: 'personal-daniel' }),
		reminder('ignored', { status: 'ignored', agent: 'personal-daniel' }),
		reminder('auto-work', {
			owner: 'Daniel',
			launchRequested: true,
			kind: 'task',
			title: 'Prepare the report'
		}),
		reminder('distant', { agent: 'personal-daniel', due: '2025-01-16T00:00:00.000Z' })
	];
	const output = listHomeReminders(items, now);

	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-ineligible-rows-and-distant-reminders',
			evidence: 'examples-cases',
			file: 'drops-ineligible-rows-and-distant-reminders.json'
		},
		[{ name: 'omits closed, auto-launched and distant reminders', input: { items, now }, output }]
	);
});

test('Sorts tied dates by ID and bounds list length', () => {
	const items = [
		reminder('tie-b', { agent: 'personal-daniel', due: '2025-01-04T10:00:00.000Z' }),
		reminder('later', { agent: 'personal-daniel', due: '2025-01-05T10:00:00.000Z' }),
		reminder('earlier', { agent: 'personal-daniel', due: '2025-01-03T10:00:00.000Z' }),
		reminder('tie-a', { agent: 'personal-daniel', due: '2025-01-04T10:00:00.000Z' })
	];
	const output = listHomeReminders(items, now);
	expect(output.map(({ itemId }) => itemId)).toEqual(['earlier', 'tie-a', 'tie-b', 'later']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sorts-tied-dates-by-id-and-bounds-list-length',
			evidence: 'examples-cases',
			file: 'sorts-tied-dates-by-id-and-bounds-list-length.json'
		},
		[{ name: 'sorts by displayed time and then item ID', input: { items, now }, output }]
	);

	const manyItems = Array.from({ length: 101 }, (_, index) =>
		reminder(`item-${String(index).padStart(3, '0')}`, { agent: 'personal-daniel' })
	);
	const capped = listHomeReminders(manyItems, now);
	expect(capped).toHaveLength(100);
	expect(capped[99]?.itemId).toBe('item-099');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sorts-tied-dates-by-id-and-bounds-list-length',
			evidence: 'examples-cases',
			file: 'sorts-tied-dates-by-id-and-bounds-list-length.json'
		},
		[
			{
				name: 'caps eligible reminders at 100 rows',
				input: { items: manyItems, now },
				output: capped
			}
		]
	);
});
