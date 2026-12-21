import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SchedulesJobs from '../../../src/components/projects-sessions/SchedulesJobs.svelte';
import { projectSchedulesJobs } from '../../../src/lib/factories/SchedulesFactory.jobs';
const at = '2026-12-20T12:00:00Z';
const job = {
	id: 'j1',
	title: 'Morning brief',
	at: '2026-12-21T08:00:00Z',
	agent: 'Ember',
	machine: 'daniel-primary-mbp',
	source: 'tracker' as const,
	paused: false,
	recurring: true,
	jobVersion: '2026-12-19T08:00:00Z',
	scheduleText: 'Every day at 08:00',
	lastRunAt: '2026-12-20T09:00:00Z',
	lastRunResult: 'sent'
};
const base = {
	now: Date.parse(at),
	timeZone: 'Europe/Lisbon',
	live: [],
	stored: [],
	scope: 'both' as const,
	runs: [
		job,
		{ ...job, id: 'j2', title: 'Exam page watch', paused: true, lastRunResult: undefined }
	]
};
const renderJobs = (view: ReturnType<typeof projectSchedulesJobs>, interactive = true) =>
	render(SchedulesJobs, { props: { view, interactive, onChoose: () => {} } }).body;
test('default jobs list shows Run now and a switch per job, as in the prototype', () => {
	const body = renderJobs(projectSchedulesJobs(base));
	expect(body).toContain('data-part="SchedulesJobs"');
	expect(body).toContain('Morning brief');
	expect(body).toContain('Ember · Every day at 08:00 · daniel-primary-mbp');
	expect(body).toContain('Next: Tomorrow 08:00 · Last: Today 09:00, sent');
	expect(body).toContain('Paused · Last: Today 09:00');
	expect(body.match(/>Run now</g)).toHaveLength(2);
	expect(body).toContain('role="switch"');
	expect(body).toContain('aria-checked="true"');
	expect(body).toContain('aria-checked="false"');
	expect(body).toContain('aria-label="Exam page watch resume"');
});
test('jobs list hides actions when the page cannot act on a job', () => {
	const body = renderJobs(projectSchedulesJobs(base), false);
	expect(body).toContain('Morning brief');
	expect(body).not.toContain('Run now');
	expect(body).not.toContain('role="switch"');
});
test('empty, loading and error jobs states show one quiet line each', () => {
	expect(renderJobs(projectSchedulesJobs({ ...base, runs: [] }))).toContain(
		'No repeating jobs here.'
	);
	const loading = renderJobs(projectSchedulesJobs({ ...base, loading: true }));
	expect(loading).toContain('Loading…');
	expect(loading).toContain('role="status"');
	expect(renderJobs(projectSchedulesJobs({ ...base, runs: null }))).toContain(
		'Repeating jobs unavailable.'
	);
});
