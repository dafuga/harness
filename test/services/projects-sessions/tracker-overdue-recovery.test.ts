import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { escalateMissedOverdueRechecks } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerOverdueRecheckEscalation';
import { recordDetachedCheckHandoff } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedCheckStore';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import { dispatcherFixture, runFixture, sampleId } from '../../support/trackerDispatcherFixture';

type Runtime = ReturnType<typeof stallRetroRuntime>;
const minute = 60_000;
const hour = 60 * minute;
const t0 = Date.parse('2026-12-19T19:52:53Z');
const stallReason =
	'stalled past its ETA (no activity for over 45 min); its session is still alive';
const requestId = '84184184-1841-4184-8418-418418418418';

function seedLive(runtime: Runtime, id: string, extra: object = {}) {
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: id,
			kind: 'task',
			project: 'harness',
			computer: 'daniel-primary-mbp',
			status: 'in_progress',
			...extra
		}
	});
}

function receipt(itemId: string, id = 659): TrackerRunReceipt {
	return {
		id,
		item_id: itemId,
		auto_token: 'fixture-token',
		attempt: 1,
		tmux: `auto-${itemId}-r${id}`
	} as unknown as TrackerRunReceipt;
}

function sweep(runtime: Runtime, now: number) {
	escalateMissedOverdueRechecks(
		runtime.store,
		Object.values(readWatchdogAlerts(runtime.store)),
		now
	);
}

function escalations(runtime: Runtime, itemId: string) {
	return Object.values(readWatchdogAlerts(runtime.store)).filter(
		(a) => a.item_id === itemId && a.kind === 'overdue' && a.identity.endsWith(':recheck-missed')
	);
}

function overdueAlerts(runtime: Runtime, itemId: string) {
	return Object.values(readWatchdogAlerts(runtime.store)).filter(
		(a) => a.item_id === itemId && a.kind === 'overdue' && !a.identity.endsWith(':recheck-missed')
	);
}

function notes(runtime: Runtime, itemId: string) {
	return (
		runtime.store.database
			.prepare('SELECT text FROM item_notes WHERE item_id = ? ORDER BY rowid')
			.all(itemId) as { text: string }[]
	).map(({ text }) => text);
}

function withRuntime(clock: { now: number }, run: (runtime: Runtime) => void) {
	const database = new DatabaseSync(':memory:');
	try {
		run(stallRetroRuntime(database, () => clock.now));
	} finally {
		database.close();
	}
}

test('replay #841: repeats coalesce by run; missed recheck names backup owner, demands disposition', () => {
	const first = Date.parse('2026-12-25T13:18:04Z');
	const clock = { now: first };
	withRuntime(clock, (runtime) => {
		seedLive(runtime, 'live841aa1');
		const run841 = receipt('live841aa1', 841);
		recordOverdueAlert(runtime.store, run841, { reason: stallReason, at: first });
		for (const stamp of [
			'2026-12-25T15:01:05Z',
			'2026-12-25T15:20:20Z',
			'2026-12-25T16:45:41Z',
			'2026-12-25T18:02:49Z'
		]) {
			clock.now = Date.parse(stamp);
			recordOverdueAlert(runtime.store, run841, { reason: stallReason, at: clock.now });
		}
		expect(overdueAlerts(runtime, 'live841aa1')).toHaveLength(1);
		expect(overdueAlerts(runtime, 'live841aa1')[0].at).toBe(first);
		expect(
			notes(runtime, 'live841aa1').filter((t) => t.includes('watchdog overdue:'))
		).toHaveLength(1);
		sweep(runtime, first + overdueRecheckMs);
		sweep(runtime, Date.parse('2026-12-25T18:32:43Z'));
		const found = escalations(runtime, 'live841aa1');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain('Backup owner: Daniel.');
		expect(found[0].reason).toContain('disposition: productive');
		expect(found[0].reason).toContain('disposition: expected wait');
		expect(found[0].reason).toContain('disposition: stop and recover');
	});
});

test('busy run: a productive disposition suppresses the missed-recheck escalation', () => {
	const clock = { now: t0 };
	withRuntime(clock, (runtime) => {
		seedLive(runtime, 'live841bb2');
		recordOverdueAlert(runtime.store, receipt('live841bb2'), { reason: stallReason, at: t0 });
		clock.now = t0 + 5 * minute;
		runtime.store.appendLocal({
			itemId: 'live841bb2',
			fields: { 'note+': 'disposition: productive - session still running the test suite' }
		});
		sweep(runtime, t0 + overdueRecheckMs + hour);
		expect(escalations(runtime, 'live841bb2')).toEqual([]);
	});
});

test('CI wait: no checkpoint escalates to the wait owner; a checkpoint keeps it quiet', () => {
	const clock = { now: t0 };
	withRuntime(clock, (runtime) => {
		for (const id of ['live841cc3', 'live841dd4']) seedCiWait(runtime, id);
		clock.now = t0 + 5 * minute;
		runtime.store.appendLocal({
			itemId: 'live841dd4',
			fields: {
				'note+': `checkpoint: PR #2342 on shared check ${requestId}; next check ${new Date(t0 + 2 * hour).toISOString()}`
			}
		});
		sweep(runtime, t0 + overdueRecheckMs + hour);
		const found = escalations(runtime, 'live841cc3');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain('Owner: Merge owner.');
		expect(found[0].reason).toContain('checkpoint');
		expect(found[0].reason).not.toContain('Backup owner:');
		expect(escalations(runtime, 'live841dd4')).toEqual([]);
	});
});

function seedCiWait(runtime: Runtime, id: string) {
	seedLive(runtime, id);
	recordDetachedCheckHandoff(
		runtime.store,
		{ itemId: id, owner: 'Merge owner', requestId, pr: 2342 },
		t0
	);
	runtime.store.appendLocal({ itemId: id, fields: { status: 'in_progress' } });
	recordOverdueAlert(runtime.store, receipt(id), { reason: stallReason, at: t0 });
}

test('approval wait: no checkpoint escalates for the checkpoint to the item owner', () => {
	const clock = { now: t0 };
	withRuntime(clock, (runtime) => {
		seedLive(runtime, 'live841ee5', {
			owner: 'Release owner',
			needs_daniel: 1,
			question: 'Approve PR #2342?'
		});
		recordOverdueAlert(runtime.store, receipt('live841ee5'), { reason: stallReason, at: t0 });
		sweep(runtime, t0 + overdueRecheckMs + hour);
		const found = escalations(runtime, 'live841ee5');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain('Owner: Release owner.');
		expect(found[0].reason).toContain('next check');
	});
});

test('paused parent: no overdue alert and no escalation (operator pause preserved)', () => {
	const clock = { now: t0 };
	withRuntime(clock, (runtime) => {
		seedLive(runtime, 'live841ff6', { schedule_off: 1, schedule_hold_reason: 'Planned wait' });
		recordOverdueAlert(runtime.store, receipt('live841ff6'), { reason: stallReason, at: t0 });
		expect(overdueAlerts(runtime, 'live841ff6')).toEqual([]);
		sweep(runtime, t0 + overdueRecheckMs + hour);
		expect(escalations(runtime, 'live841ff6')).toEqual([]);
	});
});

test('busy run: recent dispatcher activity is not overdue past its ETA', async () => {
	const fixture = dispatcherFixture({
		policy: { defaultEtaMinutes: 8, stallMinutes: 2, maxRunMinutes: 480 }
	});
	const { run } = await runFixture(fixture);
	const { service, advance, changeItem } = fixture;
	changeItem({ awaitingAnswer: false, due: new Date(run.started_at! + minute).toISOString() });
	advance(5 * minute);
	const busy = {
		type: 'monitor',
		session: 'live',
		activityAt: run.started_at! + 5 * minute
	} as const;
	expect(await service.record(sampleId, run, busy)).toEqual({
		status: 'held',
		reason: 'run still active'
	});
	expect(await service.record(sampleId, run, { type: 'monitor', session: 'live' })).toMatchObject({
		status: 'held',
		reason: expect.stringContaining('stalled past its due time')
	});
});
