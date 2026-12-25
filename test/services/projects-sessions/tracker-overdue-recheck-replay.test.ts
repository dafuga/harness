import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import {
	acknowledgeCosReceipt,
	trackerAlertAcknowledged
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import {
	noteAtClock,
	overdueEscalations,
	overdueHour,
	overdueMinute,
	overdueReceipt,
	replayActivityAt,
	replayCheckpointAt,
	replayOverdueAt,
	seedHeldItem,
	seedHeldReplay,
	seedLiveItem,
	sweepOverdue
} from '../../support/trackerOverdueRecheckFixture';

const minute = overdueMinute;
const hour = overdueHour;

test('replay #831: held hand session escalates once at first missed recheck and is retained', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayCheckpointAt;
	const runtime = stallRetroRuntime(database, () => clock);
	const setClock = (at: number) => {
		clock = at;
	};
	try {
		const deadline = seedHeldReplay({ runtime, setClock });
		sweepOverdue(runtime, deadline - minute);
		expect(overdueEscalations(runtime, 'parent831x')).toEqual([]);
		sweepOverdue(runtime, deadline + minute);
		const [first] = overdueEscalations(runtime, 'parent831x');
		expect(first).toBeDefined();
		expect(first.reason).toContain(new Date(replayCheckpointAt).toISOString());
		expect(first.reason).toContain(new Date(replayActivityAt).toISOString());
		expect(first.reason).toContain('cos-831par');
		expect(first.reason).toContain('Never auto-launch');
		expect(first.reason).toContain('explicit decision');
		// Later overdue alerts and sweeps add nothing while the case is retained.
		recordOverdueAlert(runtime.store, overdueReceipt('parent831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: deadline + hour
		});
		sweepOverdue(runtime, deadline + 3 * hour);
		sweepOverdue(runtime, deadline + 5 * hour);
		expect(overdueEscalations(runtime, 'parent831x')).toHaveLength(1);
		const retained = overdueEscalations(runtime, 'parent831x')[0];
		expect(trackerAlertAcknowledged(runtime.store, deadline + 5 * hour)(retained)).toBe(false);
		// Escalation recorded an alert only: held work was not ended or relaunched.
		const row = runtime.store.database
			.prepare('SELECT status, schedule_never FROM items WHERE id = ?')
			.get('parent831x') as { status: string; schedule_never: string };
		expect(row).toMatchObject({ status: 'blocked', schedule_never: '1' });
		const runs = runtime.store.database.prepare('SELECT count(*) AS n FROM runs').get() as {
			n: number;
		};
		expect(runs.n).toBe(0);
		const alerts = Object.values(readWatchdogAlerts(runtime.store));
		expect(acknowledgeCosReceipt(runtime.store, cosReceiptReference(retained), alerts)).toBe(true);
		expect(trackerAlertAcknowledged(runtime.store, deadline + 5 * hour)(retained)).toBe(true);
		sweepOverdue(runtime, deadline + 6 * hour);
		expect(overdueEscalations(runtime, 'parent831x')).toHaveLength(1);
	} finally {
		database.close();
	}
});

test('manual heartbeat under Never auto-launch escalates with liveness evidence', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdueAt;
	const runtime = stallRetroRuntime(database, () => clock);
	const setClock = (at: number) => {
		clock = at;
	};
	try {
		seedHeldItem(runtime, 'manual831x', 'waiting on review');
		noteAtClock({
			runtime,
			setClock,
			id: 'manual831x',
			at: replayOverdueAt,
			text: 'session heartbeat: PR work'
		});
		recordOverdueAlert(runtime.store, overdueReceipt('manual831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdueAt
		});
		sweepOverdue(runtime, replayOverdueAt + overdueRecheckMs + minute);
		const found = overdueEscalations(runtime, 'manual831x');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain(new Date(replayOverdueAt).toISOString());
		expect(found[0].reason).toContain('manual liveness unknown');
	} finally {
		database.close();
	}
});

test('stopped manual session under Never auto-launch does not escalate', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdueAt;
	const runtime = stallRetroRuntime(database, () => clock);
	const setClock = (at: number) => {
		clock = at;
	};
	try {
		seedHeldItem(runtime, 'stopped831', 'waiting on review');
		noteAtClock({
			runtime,
			setClock,
			id: 'stopped831',
			at: replayOverdueAt,
			text: 'session heartbeat: PR work'
		});
		noteAtClock({
			runtime,
			setClock,
			id: 'stopped831',
			at: replayOverdueAt + 10 * minute,
			text: 'stopped: session ended by hand'
		});
		recordOverdueAlert(runtime.store, overdueReceipt('stopped831'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdueAt
		});
		sweepOverdue(runtime, replayOverdueAt + overdueRecheckMs + hour);
		expect(overdueEscalations(runtime, 'stopped831')).toEqual([]);
	} finally {
		database.close();
	}
});

test('active progress after the overdue alert is shown as liveness evidence', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdueAt;
	const runtime = stallRetroRuntime(database, () => clock);
	const setClock = (at: number) => {
		clock = at;
	};
	try {
		seedLiveItem(runtime, 'active831x');
		recordOverdueAlert(runtime.store, overdueReceipt('active831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdueAt
		});
		const progressAt = replayOverdueAt + overdueRecheckMs - 5 * minute;
		noteAtClock({
			runtime,
			setClock,
			id: 'active831x',
			at: progressAt,
			text: 'session heartbeat: tests running'
		});
		sweepOverdue(runtime, replayOverdueAt + overdueRecheckMs + minute);
		const found = overdueEscalations(runtime, 'active831x');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain(new Date(progressAt).toISOString());
		expect(found[0].reason).toContain('live');
	} finally {
		database.close();
	}
});
