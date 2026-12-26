import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { escalateMissedOverdueRechecks } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerOverdueRecheckEscalation';
import { withTempDir } from '../../support/temporary';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

type Runtime = ReturnType<typeof stallRetroRuntime>;
const hour = 60 * 60_000;
const t0 = Date.parse('2026-12-19T19:52:53Z');
const stallReason =
	'stalled past its ETA (no activity for over 45 min); its session is still alive';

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

function withRuntime(clock: { now: number }, run: (runtime: Runtime) => void, path = ':memory:') {
	const database = new DatabaseSync(path);
	try {
		run(stallRetroRuntime(database, () => clock.now));
	} finally {
		database.close();
	}
}

test('repeats coalesce onto one overdue notice per run without backup owners or dispositions', () => {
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
		const initial = overdueAlerts(runtime, 'live841aa1');
		expect(initial).toHaveLength(1);
		expect(initial[0].at).toBe(first);
		expect(initial[0].reason).not.toContain('disposition:');
		expect(
			notes(runtime, 'live841aa1').filter((t) => t.includes('watchdog overdue:'))
		).toHaveLength(1);
		sweep(runtime, first + overdueRecheckMs);
		sweep(runtime, Date.parse('2026-12-25T18:32:43Z'));
		const found = escalations(runtime, 'live841aa1');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain('Owner: Chief of Staff.');
		expect(found[0].reason).not.toContain('Backup owner:');
		expect(found[0].reason).not.toContain('disposition:');
	});
});

test('paused items stay silent for both overdue notices and missed-recheck escalations', () => {
	const clock = { now: t0 };
	withRuntime(clock, (runtime) => {
		seedLive(runtime, 'live841ff6', { schedule_off: 1, schedule_hold_reason: 'Planned wait' });
		recordOverdueAlert(runtime.store, receipt('live841ff6'), { reason: stallReason, at: t0 });
		expect(overdueAlerts(runtime, 'live841ff6')).toEqual([]);
		sweep(runtime, t0 + overdueRecheckMs + hour);
		expect(escalations(runtime, 'live841ff6')).toEqual([]);

		// Even if an overdue alert existed before the pause, pausing silences the missed-recheck escalation.
		seedLive(runtime, 'live841gg7');
		recordOverdueAlert(runtime.store, receipt('live841gg7', 660), { reason: stallReason, at: t0 });
		expect(overdueAlerts(runtime, 'live841gg7')).toHaveLength(1);
		runtime.store.appendLocal({
			itemId: 'live841gg7',
			fields: { schedule_off: 1, schedule_hold_reason: 'Operator pause' }
		});
		sweep(runtime, t0 + overdueRecheckMs + hour);
		expect(escalations(runtime, 'live841gg7')).toEqual([]);
	});
});

test('run 5317 keeps one deadline and one missed recheck after reopening the store', async () => {
	const itemId = 'e28tspesek';
	const run = receipt(itemId, 5317);
	const first = Date.parse('2026-12-26T06:38:13.708Z');
	const second = Date.parse('2026-12-26T08:01:10.675Z');
	const clock = { now: first };
	await withTempDir('tracker-5317-', (root) => {
		const path = join(root, 'tracker.db');
		withRuntime(
			clock,
			(runtime) => {
				seedLive(runtime, itemId);
				recordOverdueAlert(runtime.store, run, { reason: stallReason, at: first });
				clock.now = Date.parse('2026-12-26T07:08:20.372Z');
				sweep(runtime, clock.now);
				expect(escalations(runtime, itemId)).toHaveLength(1);
				clock.now = Date.parse('2026-12-26T07:15:54.628Z');
				runtime.store.appendLocal({ itemId, fields: { 'note+': 'Fixed regressions' } });
			},
			path
		);
		clock.now = second;
		withRuntime(
			clock,
			(runtime) => {
				recordOverdueAlert(runtime.store, run, { reason: stallReason, at: second });
				clock.now = Date.parse('2026-12-26T08:16:18.829Z');
				runtime.store.appendLocal({ itemId, fields: { 'note+': 'Signed build' } });
				clock.now = Date.parse('2026-12-26T08:31:42.458Z');
				sweep(runtime, clock.now);
				expect(overdueAlerts(runtime, itemId).map((alert) => alert.at)).toEqual([first]);
				expect(escalations(runtime, itemId)).toHaveLength(1);
				expect(
					notes(runtime, itemId).filter((text) => text.startsWith('watchdog overdue: Run'))
				).toHaveLength(1);
			},
			path
		);
	});
});
