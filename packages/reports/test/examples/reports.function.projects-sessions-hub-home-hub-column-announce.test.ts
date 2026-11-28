import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { columnAnnouncement } from '../../src/components/projects-sessions/hub-home/hubColumnAnnounce';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-hub-column-announce';
const COLUMNS = ['todo', 'progress', 'blocked', 'done'];
const TOTAL = COLUMNS.length;
const PROGRESS = { label: 'In progress', position: COLUMNS.indexOf('progress') + 1, total: TOTAL };
const BLOCKED = { label: 'Blocked', position: COLUMNS.indexOf('blocked') + 1, total: TOTAL };

test('Column position and task count are spoken in one sentence', () => {
	const cases = [
		{
			name: 'Several tasks are counted in the plural',
			input: { ...PROGRESS, count: 5 },
			output: 'In progress, column 2 of 4. 5 tasks.'
		},
		{
			name: 'One task is spoken in the singular',
			input: { ...PROGRESS, count: 1 },
			output: 'In progress, column 2 of 4. 1 task.'
		},
		{
			name: 'An empty column says there are no tasks',
			input: { ...PROGRESS, count: 0 },
			output: 'In progress, column 2 of 4. No tasks.'
		}
	];
	for (const item of cases) expect(columnAnnouncement(item.input)).toBe(item.output);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'columnAnnouncement',
			state: 'column-position-and-task-count-are-spoken-in-one-sentence',
			evidence: 'examples-cases',
			file: 'column-position-and-task-count-are-spoken-in-one-sentence.json'
		},
		cases
	);
});

test('Needs-you and partly shown columns add their own sentence', () => {
	const cases = [
		{
			name: 'Tasks that need you and a partly drawn column each add a sentence',
			input: { ...BLOCKED, count: 12, needsYou: 3, shown: 8 },
			output: 'Blocked, column 3 of 4. 12 tasks. 3 need you. Showing 8.'
		},
		{
			name: 'One task that needs you is spoken in the singular',
			input: { ...BLOCKED, count: 12, needsYou: 1 },
			output: 'Blocked, column 3 of 4. 12 tasks. 1 needs you.'
		},
		{
			name: 'No tasks needing you adds nothing',
			input: { ...BLOCKED, count: 12, needsYou: 0 },
			output: 'Blocked, column 3 of 4. 12 tasks.'
		},
		{
			name: 'A fully drawn column adds nothing',
			input: { ...BLOCKED, count: 12, shown: 12 },
			output: 'Blocked, column 3 of 4. 12 tasks.'
		}
	];
	for (const item of cases) expect(columnAnnouncement(item.input)).toBe(item.output);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'columnAnnouncement',
			state: 'needs-you-and-partly-shown-columns-add-their-own-sentence',
			evidence: 'examples-cases',
			file: 'needs-you-and-partly-shown-columns-add-their-own-sentence.json'
		},
		cases
	);
});

test('Impossible positions and counts are refused', () => {
	const base = { ...BLOCKED, count: 5 };
	const cases = [
		{ name: 'Position 0 is before the first column', value: { ...base, position: 0 } },
		{ name: 'Position 5 is past the last of 4 columns', value: { ...base, position: 5 } },
		{ name: 'A board has at least one column', value: { ...base, total: 0 } },
		{ name: 'A count below zero is refused', value: { ...base, count: -1 } },
		{ name: 'A fractional count is refused', value: { ...base, count: 2.5 } },
		{ name: 'More need you than exist', value: { ...base, count: 2, needsYou: 3 } },
		{ name: 'More shown than exist', value: { ...base, count: 5, shown: 6 } },
		{ name: 'A position that is not a number is refused', value: { ...base, position: NaN } }
	];
	for (const item of cases) {
		expect(() => columnAnnouncement(item.value)).toThrow(RangeError);
		expect(() => columnAnnouncement(item.value)).toThrow('Impossible column numbers');
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'columnAnnouncement',
			state: 'impossible-positions-and-counts-are-refused',
			evidence: 'examples-cases',
			file: 'impossible-positions-and-counts-are-refused.json'
		},
		cases.map((item) => ({
			name: item.name,
			input: Number.isNaN(item.value.position) ? { ...item.value, position: 'NaN' } : item.value,
			output: 'RangeError'
		}))
	);
});
