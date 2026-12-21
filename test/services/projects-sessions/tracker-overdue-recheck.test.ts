import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { acknowledgeCosReceipt } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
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
