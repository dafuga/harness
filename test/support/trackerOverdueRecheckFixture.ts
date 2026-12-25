import type { TrackerRunReceipt } from '../../src/services/agents-providers/TrackerDispatcherService.types';
import type { Runtime } from '../services/projects-sessions/tracker-overdue-recheck.types';
import {
	overdueRecheckMs,
	recordOverdueAlert
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { escalateMissedOverdueRechecks } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerOverdueRecheckEscalation';

export const overdueMinute = 60_000;
export const overdueHour = 60 * overdueMinute;

export const replayCheckpointAt = Date.parse('2026-12-25T10:14:21Z');
export const replayOverdueAt = Date.parse('2026-12-25T11:29:35Z');
export const replayActivityAt = Date.parse('2026-12-25T11:46:00Z');

export function seedLiveItem(runtime: Runtime, id: string) {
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

export function seedHeldItem(runtime: Runtime, id: string, blockedReason: string) {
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

export function overdueReceipt(itemId: string): TrackerRunReceipt {
	return {
		id: 659,
		item_id: itemId,
		auto_token: 'fixture-token',
		attempt: 1,
		tmux: `auto-${itemId}-r659`
	} as unknown as TrackerRunReceipt;
}

export function overdueEscalations(runtime: Runtime, itemId: string) {
	return Object.values(readWatchdogAlerts(runtime.store)).filter(
		(alert) =>
			alert.item_id === itemId &&
			alert.kind === 'overdue' &&
			alert.identity.endsWith(':recheck-missed')
	);
}

export function sweepOverdue(runtime: Runtime, now: number) {
	escalateMissedOverdueRechecks(
		runtime.store,
		Object.values(readWatchdogAlerts(runtime.store)),
		now
	);
}

export function noteAtClock(input: {
	runtime: Runtime;
	setClock: (at: number) => void;
	id: string;
	at: number;
	text: string;
}) {
	input.setClock(input.at);
	input.runtime.store.appendLocal({ itemId: input.id, fields: { 'note+': input.text } });
}

/** Replay #831 arrangement: held hand session, checkpoint, later PR work, then overdue. */
export function seedHeldReplay(input: { runtime: Runtime; setClock: (at: number) => void }) {
	const { runtime, setClock } = input;
	seedHeldItem(runtime, 'parent831x', 'running hand-started in tmux cos-831par; no auto-launch');
	noteAtClock({
		runtime,
		setClock,
		id: 'parent831x',
		at: replayCheckpointAt,
		text: 'stopped: watchdog context handoff; resume from: parent checkpoint after PR work'
	});
	noteAtClock({
		runtime,
		setClock,
		id: 'parent831x',
		at: replayActivityAt,
		text: 'Additional PR work recorded after the checkpoint'
	});
	setClock(replayOverdueAt);
	recordOverdueAlert(runtime.store, overdueReceipt('parent831x'), {
		reason: 'stalled past its ETA (no activity for over 45 min); its session is still alive',
		at: replayOverdueAt
	});
	return replayOverdueAt + overdueRecheckMs;
}
