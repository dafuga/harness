import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import {
	acknowledgeCosReceipt,
	trackerAlertAcknowledged
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { escalateMissedOverdueRechecks } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerOverdueRecheckEscalation';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { stallAlertKind } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import type { Runtime } from './tracker-overdue-recheck.types';

const t0 = Date.parse('2026-12-19T19:52:53Z');
const minute = 60_000;

function seedLive(runtime: Runtime, id: string) {
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: id,
			kind: 'task',
			project: 'harness',
			computer: 'daniel-primary-mbp',
			status: 'in_progress'
		}
	});
}

function receipt(itemId: string): TrackerRunReceipt {
	return {
		id: 659,
		item_id: itemId,
		auto_token: 'fixture-token',
		attempt: 1,
		tmux: `auto-${itemId}-r659`
	} as unknown as TrackerRunReceipt;
}

function escalations(runtime: Runtime, itemId: string) {
	return Object.values(readWatchdogAlerts(runtime.store)).filter(
		(alert) =>
			alert.item_id === itemId &&
			alert.kind === 'overdue' &&
			alert.identity.endsWith(':recheck-missed')
	);
}

function sweep(runtime: Runtime, now: number) {
	escalateMissedOverdueRechecks(
		runtime.store,
		Object.values(readWatchdogAlerts(runtime.store)),
		now
	);
}

test('overdue alert names the Chief of Staff owner and a recheck deadline', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLive(runtime, 'live659aa1');
		recordOverdueAlert(runtime.store, receipt('live659aa1'), {
			reason: 'stalled past its ETA (no activity for over 45 min); its session is still alive',
			at: t0
		});
		const [alert] = Object.values(readWatchdogAlerts(runtime.store));
		expect(alert.reason).toContain('Owner: Chief of Staff.');
		expect(alert.reason).toContain(
			`Recheck deadline: ${new Date(t0 + overdueRecheckMs).toISOString()}.`
		);
	} finally {
		database.close();
	}
});

test('unacknowledged overdue escalates exactly once after the deadline, never before', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLive(runtime, 'live659bb2');
		recordOverdueAlert(runtime.store, receipt('live659bb2'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		sweep(runtime, t0 + overdueRecheckMs - minute);
		expect(escalations(runtime, 'live659bb2')).toEqual([]);
		sweep(runtime, t0 + overdueRecheckMs);
		sweep(runtime, t0 + overdueRecheckMs + hour());
		sweep(runtime, t0 + overdueRecheckMs + 2 * hour());
		const found = escalations(runtime, 'live659bb2');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain('Overdue recheck missed');
		expect(found[0].reason).toContain('Owner: Chief of Staff.');
		expect(found[0].reason).toContain(new Date(t0 + overdueRecheckMs).toISOString());
		const notes = (
			runtime.store.database
				.prepare('SELECT text FROM item_notes WHERE item_id = ?')
				.all('live659bb2') as { text: string }[]
		).map(({ text }) => text);
		expect(notes.some((text) => text.includes('watchdog overdue:'))).toBe(true);
	} finally {
		database.close();
	}
});

test('acknowledgement before the deadline suppresses the escalation', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLive(runtime, 'live659cc3');
		recordOverdueAlert(runtime.store, receipt('live659cc3'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		const alerts = Object.values(readWatchdogAlerts(runtime.store));
		// The hub stall watcher journals the overdue into a session-stall twin; that covering
		// alert is the one Chief of Staff acknowledges (the overdue twin is delivery-suppressed).
		const stall = alerts.find(({ kind }) => kind === stallAlertKind);
		expect(stall).toBeDefined();
		expect(acknowledgeCosReceipt(runtime.store, cosReceiptReference(stall!), alerts)).toBe(true);
		sweep(runtime, t0 + overdueRecheckMs + hour());
		expect(escalations(runtime, 'live659cc3')).toEqual([]);
	} finally {
		database.close();
	}
});

test('no escalation once the item leaves in-progress (run ended fence)', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLive(runtime, 'live659dd4');
		recordOverdueAlert(runtime.store, receipt('live659dd4'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		runtime.store.appendLocal({
			itemId: 'live659dd4',
			fields: { status: 'blocked', blocked_reason: 'waiting on prereq001x' }
		});
		sweep(runtime, t0 + overdueRecheckMs + hour());
		expect(escalations(runtime, 'live659dd4')).toEqual([]);
	} finally {
		database.close();
	}
});

test('an overdue and its stall twin escalate once between them', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLive(runtime, 'live659ee5');
		recordOverdueAlert(runtime.store, receipt('live659ee5'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		// The hub watcher already raised the covering session-stall twin for this overdue.
		const kinds = Object.values(readWatchdogAlerts(runtime.store)).map(({ kind }) => kind);
		expect(kinds).toContain('overdue');
		expect(kinds).toContain(stallAlertKind);
		sweep(runtime, t0 + overdueRecheckMs + hour());
		expect(escalations(runtime, 'live659ee5')).toHaveLength(1);
	} finally {
		database.close();
	}
});

const hour = () => 60 * minute;

const terminalReason =
	'waiting on main setup:2 fix (detachedCheckPort.ts node:sqlite under Bun 1.2.18) to land PR #2342 and coordinate primary Mac rollout + bounded-fallback verification';

async function retroReports(runtime: Runtime, parent: string) {
	const children = (await (
		await runtime.items.handle(
			new Request(`http://tracker.fixture/items?status=all&parent=${parent}`)
		)
	).json()) as { notes_log: { text: string }[] }[];
	return children.flatMap((retro) =>
		retro.notes_log.filter(({ text }) => text.includes('Stall cause '))
	);
}

async function block(runtime: Runtime, id: string, body: object) {
	const response = await runtime.items.handle(
		new Request(`http://tracker.fixture/items/${id}/block`, {
			method: 'POST',
			headers: { 'x-tracker-as': 'Chief of Staff' },
			body: JSON.stringify(body)
		})
	);
	expect(response.status).toBe(200);
}

const replayStart = Date.parse('2026-12-25T10:14:21Z');
const replayOverdue = Date.parse('2026-12-25T11:29:35Z');
const replayActivity = Date.parse('2026-12-25T11:46:00Z');

function seedHeld(runtime: Runtime, id: string, blockedReason: string) {
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: id,
			kind: 'task',
			project: 'harness',
			computer: 'dcnuc3',
			status: 'blocked',
			blocked_reason: blockedReason,
			schedule_off: 1,
			schedule_never: '1'
		}
	});
}

function noteAt(runtime: Runtime, setClock: (at: number) => void, id: string, at: number, text: string) {
	setClock(at);
	runtime.store.appendLocal({ itemId: id, fields: { 'note+': text } });
}

test('replay #831: held hand session escalates once at first missed recheck and is retained', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayStart;
	const runtime = stallRetroRuntime(database, () => clock);
	try {
		seedHeld(runtime, 'parent831x', 'running hand-started in tmux cos-831par; no auto-launch');
		noteAt(
			runtime,
			(at) => (clock = at),
			'parent831x',
			replayStart,
			'stopped: watchdog context handoff; resume from: parent checkpoint after PR work'
		);
		noteAt(
			runtime,
			(at) => (clock = at),
			'parent831x',
			replayActivity,
			'Additional PR work recorded after the checkpoint'
		);
		clock = replayOverdue;
		recordOverdueAlert(runtime.store, receipt('parent831x'), {
			reason: 'stalled past its ETA (no activity for over 45 min); its session is still alive',
			at: replayOverdue
		});
		const deadline = replayOverdue + overdueRecheckMs;
		sweep(runtime, deadline - minute);
		expect(escalations(runtime, 'parent831x')).toEqual([]);
		sweep(runtime, deadline + minute);
		const [first] = escalations(runtime, 'parent831x');
		expect(first).toBeDefined();
		expect(first.reason).toContain(new Date(replayStart).toISOString());
		expect(first.reason).toContain(new Date(replayActivity).toISOString());
		expect(first.reason).toContain('cos-831par');
		expect(first.reason).toContain('Never auto-launch');
		expect(first.reason).toContain('explicit decision');
		// Later overdue alerts and sweeps add nothing while the case is retained.
		recordOverdueAlert(runtime.store, receipt('parent831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: deadline + hour()
		});
		sweep(runtime, deadline + 3 * hour());
		sweep(runtime, deadline + 5 * hour());
		expect(escalations(runtime, 'parent831x')).toHaveLength(1);
		// Retained past the old two-hour alert lifetime until an explicit disposition.
		const retained = escalations(runtime, 'parent831x')[0];
		expect(trackerAlertAcknowledged(runtime.store, deadline + 5 * hour())(retained)).toBe(false);
		// Escalation recorded an alert only: held work was not ended or relaunched.
		const row = runtime.store.database
			.prepare('SELECT status, schedule_never FROM items WHERE id = ?')
			.get('parent831x') as { status: string; schedule_never: string };
		expect(row).toMatchObject({ status: 'blocked', schedule_never: '1' });
		expect(
			(runtime.store.database.prepare('SELECT count(*) AS n FROM runs').get() as { n: number }).n
		).toBe(0);
		const alerts = Object.values(readWatchdogAlerts(runtime.store));
		expect(acknowledgeCosReceipt(runtime.store, cosReceiptReference(retained), alerts)).toBe(true);
		expect(trackerAlertAcknowledged(runtime.store, deadline + 5 * hour())(retained)).toBe(true);
		sweep(runtime, deadline + 6 * hour());
		expect(escalations(runtime, 'parent831x')).toHaveLength(1);
	} finally {
		database.close();
	}
});

test('manual heartbeat under Never auto-launch escalates with liveness evidence', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdue;
	const runtime = stallRetroRuntime(database, () => clock);
	try {
		seedHeld(runtime, 'manual831x', 'waiting on review');
		noteAt(runtime, (at) => (clock = at), 'manual831x', replayOverdue, 'session heartbeat: PR work');
		recordOverdueAlert(runtime.store, receipt('manual831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdue
		});
		sweep(runtime, replayOverdue + overdueRecheckMs + minute);
		const found = escalations(runtime, 'manual831x');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain(new Date(replayOverdue).toISOString());
		expect(found[0].reason).toContain('manual liveness unknown');
	} finally {
		database.close();
	}
});

test('stopped manual session under Never auto-launch does not escalate', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdue;
	const runtime = stallRetroRuntime(database, () => clock);
	try {
		seedHeld(runtime, 'stopped831', 'waiting on review');
		noteAt(runtime, (at) => (clock = at), 'stopped831', replayOverdue, 'session heartbeat: PR work');
		noteAt(
			runtime,
			(at) => (clock = at),
			'stopped831',
			replayOverdue + 10 * minute,
			'stopped: session ended by hand'
		);
		recordOverdueAlert(runtime.store, receipt('stopped831'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdue
		});
		sweep(runtime, replayOverdue + overdueRecheckMs + hour());
		expect(escalations(runtime, 'stopped831')).toEqual([]);
	} finally {
		database.close();
	}
});

test('active progress after the overdue alert is shown as liveness evidence', () => {
	const database = new DatabaseSync(':memory:');
	let clock = replayOverdue;
	const runtime = stallRetroRuntime(database, () => clock);
	try {
		seedLive(runtime, 'active831x');
		recordOverdueAlert(runtime.store, receipt('active831x'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: replayOverdue
		});
		const progressAt = replayOverdue + overdueRecheckMs - 5 * minute;
		noteAt(runtime, (at) => (clock = at), 'active831x', progressAt, 'session heartbeat: tests running');
		sweep(runtime, replayOverdue + overdueRecheckMs + minute);
		const found = escalations(runtime, 'active831x');
		expect(found).toHaveLength(1);
		expect(found[0].reason).toContain(new Date(progressAt).toISOString());
		expect(found[0].reason).toContain('live');
	} finally {
		database.close();
	}
});

test('replay #659: linking the existing prerequisite adds no second stall report', async () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		for (const id of ['parent659x', 'parentc01x', 'prereq001x']) {
			runtime.store.appendLocal({
				itemId: id,
				fields: {
					title: id,
					kind: 'task',
					project: 'harness',
					computer: 'daniel-primary-mbp'
				}
			});
		}
		// Terminal setup failure opens one retro report.
		await block(runtime, 'parent659x', { reason: terminalReason });
		expect(await retroReports(runtime, 'parent659x')).toHaveLength(1);
		// Structured conversion without a recheck checkpoint (the #659 shape) stays at one.
		await block(runtime, 'parent659x', { reason: 'waiting on prereq001x', on: 'prereq001x' });
		expect(await retroReports(runtime, 'parent659x')).toHaveLength(1);
		// Plain-text conversion on a fresh parent with a distinct failure likewise.
		await block(runtime, 'parentc01x', { reason: `${terminalReason} (second host)` });
		expect(await retroReports(runtime, 'parentc01x')).toHaveLength(1);
		await block(runtime, 'parentc01x', { reason: 'waiting on prereq001x' });
		expect(await retroReports(runtime, 'parentc01x')).toHaveLength(1);
	} finally {
		database.close();
	}
});
