import { afterEach, expect, test, vi } from 'vitest';
import {
	assertTimerMockAllowed,
	pushRepeatMs,
	pushSpacingMs
} from '../src/lib/projects-sessions/timers';
import { createTimerFixture, temporaryTimerDatabase } from './support/timerFixture';

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const cleanups: Array<() => void> = [];

afterEach(() => {
	vi.restoreAllMocks();
	while (cleanups.length) cleanups.pop()?.();
});

function setup(initialIso = '2026-12-17T10:00:00Z') {
	const fixture = createTimerFixture(Date.parse(initialIso));
	cleanups.push(() => fixture.close());
	fixture.enableWorkerJobs();
	return fixture;
}

test('mock-mode production guard rejects prod and timer dispatch makes zero real fetch calls', async () => {
	expect(() => assertTimerMockAllowed({ TRACKER_TIMER_MOCK: '1', NODE_ENV: 'production' })).toThrow(
		/forbidden in production/
	);
	expect(() =>
		assertTimerMockAllowed({ TRACKER_TIMER_MOCK: '1', ENVIRONMENT: 'production' })
	).toThrow(/forbidden in production/);
	expect(() => assertTimerMockAllowed({ TRACKER_TIMER_MOCK: '1', TRACKER_ENV: 'prod' })).toThrow(
		/forbidden in production/
	);
	expect(() => assertTimerMockAllowed({ NODE_ENV: 'test' })).toThrow(/TRACKER_TIMER_MOCK=1/);

	const fetchSpy = vi.spyOn(globalThis, 'fetch');
	const fixture = setup();
	fixture.sinks.setSubscriptions([
		{ endpoint: 'https://push.example/sub-1', keys: { p256dh: 'k1', auth: 'a1' } }
	]);
	fixture.pushOp('ask-1', { title: 'Approve deploy', status: 'open', question: 'Ship now?' });
	await fixture.dispatcher.dispatch();

	expect(fetchSpy).not.toHaveBeenCalled();
	expect(fixture.sinks.logs.some((line) => line.startsWith('[MOCK]'))).toBe(true);
	expect(fixture.sinks.pushMessages).toHaveLength(1);
});

test('web-push respects quiet hours, prunes expired subscriptions, and retries with backoff', async () => {
	const fixture = setup('2026-12-17T23:00:00Z');
	fixture.sinks.setSubscriptions([
		{ endpoint: 'https://push.example/expired', keys: { p256dh: 'k1', auth: 'a1' } },
		{ endpoint: 'https://push.example/flaky', keys: { p256dh: 'k2', auth: 'a2' } }
	]);
	fixture.pushOp('ask-1', { title: 'Decision A', status: 'open', question: 'Proceed?' });

	const quiet = await fixture.dispatcher.dispatch();
	expect(quiet.jobs['web-push'].effects).toBe(0);
	expect(quiet.jobs['web-push'].nextAt).toBe(Date.parse('2026-12-18T08:00:00Z'));

	fixture.setNow(Date.parse('2026-12-18T08:00:00Z'));
	fixture.sinks.setPushOutcome('https://push.example/expired', 'gone');
	fixture.sinks.setPushOutcome('https://push.example/flaky', 'failed');
	const fail1 = await fixture.dispatcher.dispatch();
	expect(fail1.jobs['web-push'].nextAt).toBe(fixture.now() + minuteMs);
	expect(fixture.sinks.pushReports).toEqual([
		{ delivered: [], gone: ['https://push.example/expired'] }
	]);
	expect(fixture.sinks.activeEndpoints()).toEqual(['https://push.example/flaky']);

	fixture.advance(minuteMs);
	const fail2 = await fixture.dispatcher.dispatch();
	expect(fail2.jobs['web-push'].nextAt).toBe(fixture.now() + 2 * minuteMs);

	fixture.advance(2 * minuteMs);
	fixture.sinks.setPushOutcome('https://push.example/flaky', 'delivered');
	const ok = await fixture.dispatcher.dispatch();
	expect(ok.jobs['web-push'].effects).toBe(1);
	expect(ok.jobs['web-push'].nextAt).toBe(fixture.now() + pushRepeatMs);

	fixture.pushOp('ask-2', { title: 'Decision B', status: 'open', question: 'Approve B?' });
	fixture.advance(30_000);
	const tooSoon = await fixture.dispatcher.dispatch();
	expect(tooSoon.jobs['web-push'].nextAt).toBe(ok.at + pushSpacingMs);

	fixture.advance(30_000);
	const fresh = await fixture.dispatcher.dispatch();
	expect(fresh.jobs['web-push'].effects).toBe(1);
	expect(fixture.sinks.pushMessages).toHaveLength(2);
});

test('reminders retain cancellation, reschedule and delivery retry across SQLite restarts', async () => {
	const { path, remove } = temporaryTimerDatabase();
	cleanups.push(remove);
	let fixture = createTimerFixture(undefined, path);
	cleanups.push(() => fixture.close());
	fixture.enableWorkerJobs();
	fixture.pushOp('rem-cancel', {
		title: 'Cancel me',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:10:00Z'
	});
	fixture.pushOp('rem-move', {
		title: 'Move me',
		kind: 'reminder',
		status: 'open',
		remind_at: '2026-12-17T10:15:00Z'
	});

	const first = await fixture.dispatcher.dispatch();
	expect(first.nextAlarmAt).toBe(Date.parse('2026-12-17T10:10:00Z'));

	fixture.advance(5 * minuteMs);
	fixture.pushOp('rem-cancel', { status: 'done' });
	fixture.pushOp('rem-move', { remind_at: '2026-12-17T10:30:00Z' });

	fixture.setNow(Date.parse('2026-12-17T10:15:00Z'));
	const afterMove = await fixture.dispatcher.dispatch();
	expect(afterMove.jobs.reminders.effects).toBe(0);
	expect(afterMove.nextAlarmAt).toBe(Date.parse('2026-12-17T10:30:00Z'));

	fixture.setNow(Date.parse('2026-12-17T10:30:00Z'));
	fixture.sinks.setReminderOutcome({ ok: false, error: 'HTTP 503' });
	const retry = await fixture.dispatcher.dispatch();
	expect(retry.jobs.reminders.nextAt).toBe(fixture.now() + minuteMs);

	fixture.close();
	fixture = createTimerFixture(Date.parse('2026-12-17T10:30:59.999Z'), path);
	expect((await fixture.dispatcher.dispatch()).jobs.reminders.effects).toBe(0);
	fixture.advance(1);
	vi.spyOn(fixture.sinks.reminders, 'deliver').mockResolvedValueOnce({
		ok: 'false' as unknown as boolean
	});
	const malformed = await fixture.dispatcher.dispatch();
	expect(malformed.jobs.reminders).toMatchObject({ effects: 0, nextAt: fixture.now() + minuteMs });
	fixture.advance(minuteMs);
	fixture.sinks.setReminderOutcome({ ok: true });
	const delivered = await fixture.dispatcher.dispatch();
	expect(delivered.jobs.reminders.effects).toBe(1);
	expect(fixture.sinks.reminderDeliveries).toHaveLength(1);
	expect(fixture.sinks.reminderDeliveries[0].itemId).toBe('rem-move');
	fixture.close();
	fixture = createTimerFixture(Date.parse('2026-12-17T10:32:00Z'), path);
	expect((await fixture.dispatcher.dispatch()).jobs.reminders.effects).toBe(0);
});

test('ignore-expiry restores timed ignores while leaving permanent ignores untouched', async () => {
	const fixture = setup();
	fixture.pushOp('ign-perm', {
		title: 'Permanent ignore',
		status: 'ignored',
		ignored_from: 'open',
		ignored_until: null
	});
	fixture.pushOp('ign-iso', {
		title: 'Timed ISO ignore',
		status: 'ignored',
		ignored_from: 'blocked',
		ignored_until: '2026-12-17T12:00:00Z'
	});
	fixture.pushOp('ign-date', {
		title: 'Timed date ignore',
		status: 'ignored',
		ignored_from: 'open',
		ignored_until: '2026-12-18'
	});

	const before = await fixture.dispatcher.dispatch();
	expect(before.jobs['ignore-expiry'].nextAt).toBe(Date.parse('2026-12-17T12:00:00Z'));

	fixture.setNow(Date.parse('2026-12-17T12:00:00Z'));
	const isoExpired = await fixture.dispatcher.dispatch();
	expect(isoExpired.jobs['ignore-expiry'].effects).toBe(1);
	expect(fixture.readItemState('ign-iso')?.status).toBe('blocked');
	expect(fixture.readItemState('ign-perm')?.status).toBe('ignored');

	fixture.setNow(Date.parse('2026-12-18T00:00:00Z'));
	const dateExpired = await fixture.dispatcher.dispatch();
	expect(dateExpired.jobs['ignore-expiry'].effects).toBe(1);
	expect(fixture.readItemState('ign-date')?.status).toBe('open');

	fixture.advance(30 * 24 * hourMs);
	const monthLater = await fixture.dispatcher.dispatch();
	expect(monthLater.jobs['ignore-expiry'].effects).toBe(0);
	expect(fixture.readItemState('ign-perm')?.status).toBe('ignored');
});

test('recurring collapses missed ticks into a single run intent and advances due', async () => {
	const fixture = setup('2026-12-17T09:30:00Z');
	fixture.pushOp('rec-hourly', {
		title: 'Hourly check',
		status: 'open',
		every: '@hourly',
		every_tz: 'UTC',
		due: '2026-12-17T10:00:00Z'
	});

	const initial = await fixture.dispatcher.dispatch();
	expect(initial.jobs.recurring.nextAt).toBe(Date.parse('2026-12-17T10:00:00Z'));

	fixture.setNow(Date.parse('2026-12-17T14:30:00Z'));
	const caughtUp = await fixture.dispatcher.dispatch();
	expect(caughtUp.jobs.recurring.effects).toBe(1);
	expect(caughtUp.jobs.recurring.nextAt).toBe(Date.parse('2026-12-17T15:00:00Z'));
	expect(fixture.sinks.runIntents).toHaveLength(1);
	expect(fixture.sinks.runIntents[0]).toMatchObject({
		itemId: 'rec-hourly',
		occurrence: '2026-12-17T14:00:00Z',
		nextDue: '2026-12-17T15:00:00Z',
		missed: [
			'2026-12-17T10:00:00Z',
			'2026-12-17T11:00:00Z',
			'2026-12-17T12:00:00Z',
			'2026-12-17T13:00:00Z'
		]
	});
	expect(fixture.readItemState('rec-hourly')?.due).toBe('2026-12-17T15:00:00Z');

	fixture.advance(5 * minuteMs);
	const replay = await fixture.dispatcher.dispatch();
	expect(replay.jobs.recurring.effects).toBe(0);
	expect(fixture.sinks.runIntents).toHaveLength(1);
});

test('permanent pauses and repeating reminders never emit job intents', async () => {
	const fixture = setup();
	const job = { title: 'Hourly check', every: '@hourly', due: '2026-12-17T10:00:00Z' };
	fixture.pushOp('paused', { ...job, schedule_never: '1', schedule_off: 1 });
	fixture.pushOp('reminder', { ...job, kind: 'reminder' });
	await fixture.dispatcher.dispatch();
	expect(fixture.sinks.runIntents).toHaveLength(0);
});
