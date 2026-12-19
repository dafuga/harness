import { expect, test } from 'vitest';
import { projectSchedules, scheduleMonth } from '../../src/lib/factories/SchedulesFactory';
const instant = '2026-12-31T17:15:00Z';
const input = {
	now: Date.parse(instant),
	timeZone: 'Asia/Manila',
	scope: 'both' as const,
	stored: [],
	live: [
		{ itemId: '1', title: 'A live reminder', at: instant, updatedAt: instant, repeats: null },
		{
			itemId: '2',
			title: 'Next month',
			at: '2027-02-01T01:00:00Z',
			updatedAt: instant,
			repeats: null
		}
	],
	runs: [
		{
			id: '1',
			title: 'Nightly',
			at: instant,
			agent: 'harness',
			machine: null,
			source: 'tracker' as const,
			paused: true,
			recurring: true
		}
	]
};
test('correct month, scoped rows and separate reminder/job identities at a zone boundary', () => {
	const model = projectSchedules(input);
	expect(model.today).toBe('2027-01-01');
	expect(model.cells[0].iso).toBe('2026-12-28');
	expect(model.cells.length % 7).toBe(0);
	expect(model.selectedRows.map((row) => row.key)).toEqual(['live-1', 'job-tracker-1']);
	expect(model.active).toBe(0);
	expect(model.later.map((row) => row.title)).toEqual(['Next month']);
	expect(projectSchedules({ ...input, scope: 'personal' }).jobs).toEqual([]);
	expect(projectSchedules({ ...input, timeZone: 'Europe/Lisbon' }).today).toBe('2026-12-31');
	expect(scheduleMonth(model.today, -1)).toBe('2026-12-01');
});
test('no demo data or one-shot jobs, display the full chosen month', () => {
	expect(projectSchedules({ ...input, live: null, runs: null }).todayRows).toEqual([]);
	const next = projectSchedules({
		...input,
		selected: '2027-02-01',
		runs: [{ ...input.runs[0], recurring: false }]
	});
	expect(next.selectedRows.map((row) => row.key)).toEqual(['live-2']);
	expect(next.jobs).toEqual([]);
});
