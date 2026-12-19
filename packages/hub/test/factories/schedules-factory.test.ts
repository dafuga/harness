import { listHomeSchedule } from '../../../reports/src/lib/projects-sessions/hub-home/homeSchedule';
import { homeRunPayload } from '../../../reports/src/lib/projects-sessions/hub-home/homeProviderPayload';
import { expect, test } from 'vitest';
import {
	projectSchedules,
	scheduleMonth,
	jobCommand,
	jobSummary
} from '../../src/lib/factories/SchedulesFactory';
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

test('job actions require the current tracker version and never invent a last run', () => {
	const paused = { ...input.runs[0], jobVersion: instant };
	expect(jobCommand(paused, 0, 'id')).toBeNull();
	expect(jobCommand(paused, 1, 'id')?.kind).toBe('job-resume');
	const live = { ...paused, paused: false };
	expect(jobCommand(live, 0, 'id')).toMatchObject({
		itemId: '1',
		kind: 'job-run',
		jobVersion: instant
	});
	expect(jobCommand(live, 1, 'id')?.kind).toBe('job-pause');
	expect(jobCommand({ ...live, source: 'claude' }, 0, 'id')).toBeNull();
	expect(jobCommand(input.runs[0], 1, 'id')).toBeNull();
	expect(jobSummary(live, 'UTC')).toContain('Last: Not reported');
	expect(jobSummary({ ...live, lastRunAt: instant }, 'UTC')).toContain('17:15');
});

test('next due and most recent real run survive the home payload without exposing reminders or a busy job action', () => {
	const job = {
		id: 'job001',
		agent: 'harness',
		status: 'open' as const,
		title: 'Test',
		updated_at: instant,
		due: '2027-02-01T00:00:00Z',
		occurrence: '2026-12-30T17:15:00Z',
		recurring: true,
		every: '@daily'
	};
	const run = {
		id: 1,
		item_id: job.id,
		state: 'finished',
		started_at: input.now,
		ended_at: input.now
	};
	const schedule = listHomeSchedule(
		{
			items: [job, { ...job, id: 'reminder', kind: 'reminder' }],
			runs: [run, { ...run, id: 2, started_at: input.now - 10000 }]
		},
		[],
		input.now
	);
	expect(schedule.scheduled).toHaveLength(1);
	const listed = homeRunPayload.parse(schedule.scheduled[0]);
	expect(listed).toMatchObject({
		at: new Date(job.due).toISOString(),
		lastRunAt: new Date(instant).toISOString(),
		jobVersion: instant,
		scheduleText: '@daily'
	});
	const busy = listHomeSchedule(
		{ items: [job], runs: [{ ...run, state: 'running', ended_at: null }] },
		[],
		input.now
	);
	expect(busy.scheduled[0].jobVersion).toBeUndefined();
});
