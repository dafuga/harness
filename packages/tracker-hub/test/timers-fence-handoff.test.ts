import { afterEach, expect, test } from 'vitest';
import { defaultFenceTtlMs, timerJobNames } from '../src/lib/projects-sessions/timers';
import type { TimerTestFixture } from './support/timerFixture';
import { createTimerFixture } from './support/timerFixture';

const cleanups: Array<() => void> = [];

afterEach(() => {
	while (cleanups.length) cleanups.pop()?.();
});

function setup(initialIso = '2026-12-17T10:00:00Z') {
	const fixture = createTimerFixture(Date.parse(initialIso));
	cleanups.push(() => fixture.close());
	return fixture;
}

function macOp(
	fixture: TimerTestFixture,
	action: 'acquire' | 'renew' | 'release' | 'record',
	params: { job: string; owner: string; generation: number; operation: string; cursor?: number }
) {
	return fixture.fence.handleMacFence({
		action,
		...params,
		...(action === 'acquire' || action === 'renew'
			? { db_id: fixture.hubStore.dbId, cursor: params.cursor ?? fixture.hubStore.maxSeq() }
			: {}),
		...(action === 'record' ? { result: 'sent' } : {})
	});
}

test('races Mac and Worker with one effect and stale lease rejection', async () => {
	const fixture = setup();
	fixture.pushOp('rem-1', {
		title: 'Race reminder',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:00:00Z'
	});
	const operation = `reminders|remind_at|rem-1|${fixture.hubStore.opsSince(0, 10)[0].hlc}|0`;
	const job = 'reminders';

	expect((await fixture.dispatcher.dispatch()).jobs.reminders.ran).toBe(false);
	expect(fixture.fence.setJobOwner({ job, owner: 'mac', generation: 0 }).ok).toBe(true);
	expect(
		macOp(fixture, 'acquire', {
			job,
			owner: 'mac-1',
			generation: 1,
			operation: 'bad-cursor',
			cursor: fixture.hubStore.maxSeq() - 1
		}).allowed
	).toBe(false);
	expect(
		macOp(fixture, 'acquire', { job, owner: 'mac-1', generation: 1, operation: 'acq-1' })
	).toMatchObject({ allowed: true, generation: 2 });
	expect(
		macOp(fixture, 'acquire', { job, owner: 'mac-2', generation: 2, operation: 'acq-2' }).allowed
	).toBe(false);
	expect((await fixture.dispatcher.dispatch()).jobs.reminders.ran).toBe(false);

	expect(macOp(fixture, 'record', { job, owner: 'mac-1', generation: 2, operation }).allowed).toBe(
		true
	);
	expect(fixture.fence.setJobOwner({ job, owner: 'worker', generation: 2 }).ok).toBe(false);

	macOp(fixture, 'release', { job, owner: 'mac-1', generation: 2, operation: 'rel-1' });
	expect(fixture.fence.setJobOwner({ job, owner: 'worker', generation: 2 })).toEqual({
		ok: true,
		owner: 'worker',
		generation: 3
	});
	expect((await fixture.dispatcher.dispatch()).jobs.reminders).toMatchObject({
		ran: true,
		effects: 0
	});
	expect(fixture.sinks.reminderDeliveries).toHaveLength(0);
	expect(
		macOp(fixture, 'record', { job, owner: 'mac-1', generation: 2, operation: 'reminders|other|0' })
			.allowed
	).toBe(false);
});

function seedMacJobs(fixture: TimerTestFixture, owner: string) {
	for (const job of timerJobNames) {
		fixture.fence.setJobOwner({ job, owner: 'mac', generation: 0 });
		const acq = macOp(fixture, 'acquire', { job, owner, generation: 1, operation: `acq-${job}` });
		expect(acq.allowed).toBe(true);
	}
}

test('hands off one job to Worker while unrelated Mac jobs continue, then reverses cleanly', async () => {
	const fixture = setup();
	seedMacJobs(fixture, 'mac-main');
	macOp(fixture, 'release', {
		job: 'reminders',
		owner: 'mac-main',
		generation: 2,
		operation: 'rel-rem'
	});
	expect(fixture.fence.setJobOwner({ job: 'reminders', owner: 'worker', generation: 2 }).ok).toBe(
		true
	);

	fixture.pushOp('rem-2', {
		title: 'Worker owned reminder',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:00:00Z'
	});
	const summary = await fixture.dispatcher.dispatch();
	expect(summary.jobs.reminders).toMatchObject({ ran: true, effects: 1 });
	expect([
		summary.jobs['web-push'].ran,
		summary.jobs['ignore-expiry'].ran,
		summary.jobs.recurring.ran
	]).toEqual([false, false, false]);

	fixture.advance(defaultFenceTtlMs / 2);
	for (const job of ['web-push', 'ignore-expiry', 'recurring'] as const) {
		const ren = macOp(fixture, 'renew', {
			job,
			owner: 'mac-main',
			generation: 2,
			operation: `ren-${job}`
		});
		expect(ren.allowed).toBe(true);
	}
	expect(fixture.fence.setJobOwner({ job: 'reminders', owner: 'mac', generation: 3 })).toEqual({
		ok: true,
		owner: 'mac',
		generation: 4
	});
	fixture.pushOp('rem-3', {
		title: 'Mac resumed reminder',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:00:00Z'
	});
	expect((await fixture.dispatcher.dispatch()).jobs.reminders.ran).toBe(false);
	const back = macOp(fixture, 'acquire', {
		job: 'reminders',
		owner: 'mac-main',
		generation: 4,
		operation: 'acq-back'
	});
	expect(back).toMatchObject({ allowed: true, generation: 5 });
});

test('survives DO restart and replay without duplicating any timer effect', async () => {
	const fixture = setup('2026-12-17T10:00:00Z');
	fixture.enableWorkerJobs();
	fixture.sinks.setSubscriptions([
		{ endpoint: 'https://push.example/sub-1', keys: { p256dh: 'k1', auth: 'a1' } }
	]);
	fixture.pushOp('ask-r', { title: 'Restart ask', status: 'open', question: 'Ready?' });
	fixture.pushOp('rem-r', {
		title: 'Restart rem',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:00:00Z'
	});
	fixture.pushOp('ign-r', {
		title: 'Restart ign',
		status: 'ignored',
		ignored_from: 'open',
		ignored_until: '2026-12-17T10:00:00Z'
	});
	fixture.pushOp('rec-r', {
		title: 'Restart rec',
		status: 'open',
		every: '@hourly',
		every_tz: 'UTC',
		due: '2026-12-17T10:00:00Z'
	});

	const first = await fixture.dispatcher.dispatch();
	expect(first.jobs['web-push'].effects).toBe(1);
	expect(first.jobs.reminders.effects).toBe(1);
	expect(first.jobs['ignore-expiry'].effects).toBe(1);
	expect(first.jobs.recurring.effects).toBe(1);

	fixture.restartDispatcher();
	fixture.advance(5_000);
	const afterRestart = await fixture.dispatcher.dispatch();
	expect(afterRestart.jobs['web-push'].effects).toBe(0);
	expect(afterRestart.jobs.reminders.effects).toBe(0);
	expect(afterRestart.jobs['ignore-expiry'].effects).toBe(0);
	expect(afterRestart.jobs.recurring.effects).toBe(0);
	expect(fixture.sinks.pushMessages).toHaveLength(1);
	expect(fixture.sinks.reminderDeliveries).toHaveLength(1);
	expect(fixture.sinks.runIntents).toHaveLength(1);
});
