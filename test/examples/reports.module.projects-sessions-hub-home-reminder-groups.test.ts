import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { reminderGroups } from '../../packages/reports/src/lib/projects-sessions/hub-home/reminderGroups';

test('Provides both named empty groups', () => {
	const rows: Array<{ id: string }> = [];
	const actual = reminderGroups(rows, () => ({}));
	expect(actual).toHaveLength(2);
	expect(actual.map(({ id }) => id)).toEqual(['work', 'personal']);
	for (const group of actual) {
		expect(group.rows).toEqual([]);
		expect(group.sections).toEqual([]);
		expect(group.empty).toMatch(/reminders/);
	}
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-reminder-groups',
			symbol: 'reminderGroups',
			state: 'provides-both-named-empty-groups',
			evidence: 'examples-cases',
			file: 'provides-both-named-empty-groups.json'
		},
		[{ name: 'no reminders', input: { rows, of: 'empty classification' }, output: actual }]
	);
});

test('Keeps first work-project appearance order', () => {
	const rows = [
		{ id: 'a1', project: 'Alpha', dueAt: '2026-11-29T09:00:00.000Z' },
		{ id: 'b1', project: 'Beta', dueAt: '2026-11-29T10:00:00.000Z' },
		{ id: 'a2', project: 'Alpha', dueAt: '2026-11-29T11:00:00.000Z' }
	];
	const actual = reminderGroups(rows, (row) => ({ group: 'work', project: row.project }));
	expect(actual[0].rows).toEqual(rows);
	expect(actual[0].sections).toEqual([
		{ project: 'Alpha', rows: [rows[0], rows[2]] },
		{ project: 'Beta', rows: [rows[1]] }
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-reminder-groups',
			symbol: 'reminderGroups',
			state: 'keeps-first-work-project-appearance-order',
			evidence: 'examples-cases',
			file: 'keeps-first-work-project-appearance-order.json'
		},
		[
			{
				name: 'interleaved Alpha, Beta, Alpha reminders',
				input: { rows, of: '(row) => ({ group: work, project: row.project })' },
				output: actual
			}
		]
	);
});

test('Separates personal rows and names ungrouped work', () => {
	const rows = [
		{ id: 'w1', group: 'work' as const, project: null },
		{ id: 'p1', group: 'personal' as const },
		{ id: 'p2', group: 'personal' as const },
		{ id: 'w2', group: 'work' as const }
	];
	const actual = reminderGroups(rows, ({ group, project }) => ({ group, project }));
	expect(actual[0].rows).toEqual([rows[0], rows[3]]);
	expect(actual[0].sections).toEqual([{ project: 'Other', rows: [rows[0], rows[3]] }]);
	expect(actual[1].rows).toEqual([rows[1], rows[2]]);
	expect(actual[1].sections).toEqual([{ project: null, rows: [rows[1], rows[2]] }]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-reminder-groups',
			symbol: 'reminderGroups',
			state: 'separates-personal-rows-and-names-ungrouped-work',
			evidence: 'examples-cases',
			file: 'separates-personal-rows-and-names-ungrouped-work.json'
		},
		[
			{
				name: 'ungrouped work and multiple personal reminders',
				input: { rows, of: '(row) => ({ group: row.group, project: row.project })' },
				output: actual
			}
		]
	);
});
