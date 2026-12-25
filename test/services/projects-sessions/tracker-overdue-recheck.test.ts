import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { acknowledgeCosReceipt } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { stallAlertKind } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import {
	overdueEscalations,
	overdueHour,
	overdueMinute,
	overdueReceipt,
	seedLiveItem,
	sweepOverdue
} from '../../support/trackerOverdueRecheckFixture';
import type { Runtime } from './tracker-overdue-recheck.types';

const t0 = Date.parse('2026-12-19T19:52:53Z');
const minute = overdueMinute;
const hour = () => overdueHour;

test('overdue alert names the Chief of Staff owner and a recheck deadline', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLiveItem(runtime, 'live659aa1');
		recordOverdueAlert(runtime.store, overdueReceipt('live659aa1'), {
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
		seedLiveItem(runtime, 'live659bb2');
		recordOverdueAlert(runtime.store, overdueReceipt('live659bb2'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		sweepOverdue(runtime, t0 + overdueRecheckMs - minute);
		expect(overdueEscalations(runtime, 'live659bb2')).toEqual([]);
		sweepOverdue(runtime, t0 + overdueRecheckMs);
		sweepOverdue(runtime, t0 + overdueRecheckMs + hour());
		sweepOverdue(runtime, t0 + overdueRecheckMs + 2 * hour());
		const found = overdueEscalations(runtime, 'live659bb2');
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
		seedLiveItem(runtime, 'live659cc3');
		recordOverdueAlert(runtime.store, overdueReceipt('live659cc3'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		const alerts = Object.values(readWatchdogAlerts(runtime.store));
		// The hub stall watcher journals the overdue into a session-stall twin; that covering
		// alert is the one Chief of Staff acknowledges (the overdue twin is delivery-suppressed).
		const stall = alerts.find(({ kind }) => kind === stallAlertKind);
		expect(stall).toBeDefined();
		expect(acknowledgeCosReceipt(runtime.store, cosReceiptReference(stall!), alerts)).toBe(true);
		sweepOverdue(runtime, t0 + overdueRecheckMs + hour());
		expect(overdueEscalations(runtime, 'live659cc3')).toEqual([]);
	} finally {
		database.close();
	}
});

test('no escalation once the item leaves in-progress (run ended fence)', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLiveItem(runtime, 'live659dd4');
		recordOverdueAlert(runtime.store, overdueReceipt('live659dd4'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		runtime.store.appendLocal({
			itemId: 'live659dd4',
			fields: { status: 'blocked', blocked_reason: 'waiting on prereq001x' }
		});
		sweepOverdue(runtime, t0 + overdueRecheckMs + hour());
		expect(overdueEscalations(runtime, 'live659dd4')).toEqual([]);
	} finally {
		database.close();
	}
});

test('an overdue and its stall twin escalate once between them', () => {
	const database = new DatabaseSync(':memory:');
	const runtime = stallRetroRuntime(database, () => t0);
	try {
		seedLiveItem(runtime, 'live659ee5');
		recordOverdueAlert(runtime.store, overdueReceipt('live659ee5'), {
			reason: 'stalled past its ETA; its session is still alive',
			at: t0
		});
		// The hub watcher already raised the covering session-stall twin for this overdue.
		const kinds = Object.values(readWatchdogAlerts(runtime.store)).map(({ kind }) => kind);
		expect(kinds).toContain('overdue');
		expect(kinds).toContain(stallAlertKind);
		sweepOverdue(runtime, t0 + overdueRecheckMs + hour());
		expect(overdueEscalations(runtime, 'live659ee5')).toHaveLength(1);
	} finally {
		database.close();
	}
});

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
