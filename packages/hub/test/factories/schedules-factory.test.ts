import type { HomeChatReceipt } from '../../../reports/src/lib/projects-sessions/hub-home/homeChat.types';
import { listHomeSchedule } from '../../../reports/src/lib/projects-sessions/hub-home/homeSchedule';
import { homeRunPayload } from '../../../reports/src/lib/projects-sessions/hub-home/homeProviderPayload';
import { expect, test } from 'vitest';
import {
	projectSchedules,
	scheduleMonth,
	jobCommand,
	jobSummary
} from '../../src/lib/factories/SchedulesFactory';
import { prepareSchedule } from '../../src/lib/factories/SchedulesFactory.prepare';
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
test('one call prepares what the page draws for a tab and scope', () => {
	const view = prepareSchedule(input, 'Reminders');
	expect(view.summary).toBe('1 due now · 1 coming up');
	expect(view.areas.map((area) => [area.title, area.rows.length])).toEqual([
		['Work', 0],
		['Personal', 2]
	]);
	expect([view.scope, view.compact, view.list]).toEqual(['both', false, 'default']);
	expect(prepareSchedule(input, 'Repeating jobs').summary).toBe('0 repeating jobs on · 1 paused');
	expect(prepareSchedule(input, 'Reminders', 'work').list).toBe('empty');
	const quiet = { ...input, live: [], runs: [] };
	expect(prepareSchedule(quiet, 'Reminders').list).toBe('compact-empty');
	expect(prepareSchedule({ ...quiet, loading: true }, 'Reminders').list).toBe('compact-loading');
	expect(prepareSchedule({ ...quiet, live: null }, 'Reminders').list).toBe('compact-unavailable');
	expect(prepareSchedule({ ...input, live: null }, 'Reminders').list).toBe('unavailable');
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
	expect(jobCommand(live, 0, 'id')).toMatchObject({ itemId: '1', kind: 'job-run' });
	expect(jobCommand(live, 0, 'id')?.jobVersion).toBe(instant);
	expect(jobCommand(live, 1, 'id')?.kind).toBe('job-pause');
	expect(jobCommand({ ...live, source: 'claude' }, 0, 'id')).toBeNull();
	expect(jobCommand(input.runs[0], 1, 'id')).toBeNull();
	expect(jobCommand({ ...live, recurring: false }, 0, 'id')).toBeNull();
	expect(jobCommand({ ...live, jobVersion: 'not-a-date' }, 1, 'id')).toBeNull();
	expect(jobSummary(live, 'UTC')).toContain('Last: Not reported');
	expect(jobSummary({ ...live, lastRunAt: instant }, 'UTC')).toContain('17:15');
});

test('repeating jobs project active and paused counts across scopes', () => {
	const runs = [input.runs[0], { ...input.runs[0], id: '2', title: 'Hourly', paused: false }];
	const all = projectSchedules({ ...input, runs });
	const work = projectSchedules({ ...input, scope: 'work', runs });
	const personal = projectSchedules({ ...input, scope: 'personal', runs });
	expect([all.jobs.length, all.active, work.reminders, personal.jobs]).toEqual([2, 1, [], []]);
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
		outcome: 'sent',
		started_at: input.now,
		ended_at: input.now
	};
	const schedule = listHomeSchedule(
		{
			items: [job, { ...job, id: 'reminder', kind: 'reminder' }],
			runs: [run, { ...run, id: 2, outcome: 'old', started_at: input.now - 10000 }]
		},
		[],
		input.now
	);
	expect(schedule.scheduled).toHaveLength(1);
	const listed = homeRunPayload.parse(schedule.scheduled[0]);
	expect(listed).toMatchObject({
		at: new Date(job.due).toISOString(),
		lastRunAt: new Date(instant).toISOString(),
		lastRunResult: 'sent',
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

import { liveTracker } from '../support/liveTracker';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { homeChatInput } from '../../../reports/src/lib/projects-sessions/hub-home/homeChatInput';
import { reminderAt } from '../../../reports/src/lib/projects-sessions/hub-home/reminderTimes';

test.each(['personal', 'work'])(
	'creates a real %s reminder through the linked Mac without launching work',
	async (area) => {
		const tracker = liveTracker();
		try {
			const input = {
				id: crypto.randomUUID(),
				itemId: 'new:' + area,
				agentId: 'cos',
				kind: 'reminder-create',
				text: 'Review travel plans',
				question: null,
				armed: '2027-07-20T08:15:00.000Z'
			};
			expect(homeChatInput.safeParse(input).success).toBe(true);
			const receipt = await createHomeChatWriter(tracker.fetcher)(input);
			expect(receipt.status).toBe('sent');
			expect(tracker.asked).toEqual(['/items']);
			expect(tracker.items.getStored(receipt.messageId!)).toMatchObject({
				kind: 'reminder',
				agent: area === 'personal' ? 'personal' : 'harness',
				title: input.text,
				remind_at: input.armed,
				auto: null
			});
			expect(homeChatInput.safeParse({ ...input, itemId: 'existing' }).success).toBe(false);
		} finally {
			tracker.close();
		}
	}
);
test('Lisbon reminder times reject invalid dates and nonexistent wall clocks', () => {
	expect(reminderAt('2027-07-20', '09:15')).toBe('2027-07-20T08:15:00.000Z');
	expect(reminderAt('2027-12-20', '09:15')).toBe('2027-12-20T09:15:00.000Z');
	expect(() => reminderAt('2027-03-28', '01:30')).toThrow();
	expect(() => reminderAt('2027-02-30', '12:00')).toThrow();
});

import { reminderCreator } from '../../src/components/projects-sessions/builtRemindersView';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest, sheets, payload as snapshot } from '../support/hubHomeFixture';

test('an owner reminder is claimed once and retry checks its receipt without another write', async () => {
	const { db, close } = await sheets();
	const tracker = liveTracker();
	try {
		const fixture = overviewFixture();
		const deps = { ...fixture.homeDeps(), db };
		const cookie = await fixture.browser();
		const bearer = await fixture.native();
		const publish = () =>
			serveHubHome(homeRequest('PUT', { bearer }, '', { ...snapshot, reminders: [] }), deps);
		await publish();
		let sends = 0;
		const submit = reminderCreator(
			async (message) => {
				sends++;
				const response = await serveHubHome(
					homeRequest('POST', { cookie }, '/chat', message),
					deps
				);
				expect(response.status).toBe(202);
				throw Error('response lost');
			},
			async (id) =>
				(
					await serveHubHome(homeRequest('GET', { cookie }, '/chat?id=' + id), deps)
				).json() as Promise<HomeChatReceipt>
		);
		const draft = {
			title: 'Review ticket',
			date: '2027-07-20',
			time: '09:15',
			area: 'work' as const
		};
		await expect(submit(draft)).rejects.toThrow('response lost');
		const { messages } = (await (await publish()).json()) as { messages: unknown[] };
		expect(messages).toHaveLength(1);
		const { id, status } = await createHomeChatWriter(tracker.fetcher)(messages[0], 'web');
		const put = await serveHubHome(homeRequest('PUT', { bearer }, '/chat', { id, status }), deps);
		expect(put.status).toBe(200);
		await submit(draft);
		expect(sends).toBe(1);
		expect(tracker.asked).toEqual(['/items']);
	} finally {
		tracker.close();
		await close();
	}
});
