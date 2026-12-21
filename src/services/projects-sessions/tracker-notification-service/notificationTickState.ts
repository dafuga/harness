// @harness-uid u_vqnqshfas2
import { flagged, parkedUntil } from './notificationRules';
import type { TrackerNotificationOptions } from '../TrackerNotificationService.types';
import type { DeliveryAttempt, TrackerNotificationState } from './notificationState.types';
import { currentDirectAttempt } from './directReminders';
import { currentScheduledAttempt, isScheduledReminderAttempt } from './scheduledReminders';

function holdIssued(
	attempt: DeliveryAttempt,
	options: TrackerNotificationOptions,
	paused: boolean
): boolean {
	if (attempt.kind !== 'outbox' && attempt.kind !== 'attention') return false;
	const chief = options.webhook?.destination;
	if (options.role !== 'hub' || !chief) return true;
	if (!paused) return false;
	if (attempt.kind === 'attention') return true;
	const { destination } = attempt.request;
	return attempt.holdWhenPaused ?? (destination.id === chief.id && destination.kind === chief.kind);
}

function issueStillCurrent(
	state: TrackerNotificationState,
	attempt: DeliveryAttempt,
	options: TrackerNotificationOptions
) {
	if (attempt.kind === 'scheduled') return currentScheduledAttempt(state, attempt, options.source);
	if (attempt.kind === 'reminders') return currentDirectAttempt(state, attempt, options);
	return askIds(state, attempt).every((id) => flagged(options.source.item(id)));
}

function askIds(state: TrackerNotificationState, attempt: DeliveryAttempt): string[] {
	if (attempt.kind === 'attention')
		return attempt.keys.flatMap((key) => {
			const row = state.attention.get(key);
			return row && (row.kind === 'needs_daniel' || row.line.needs_daniel) ? [row.itemId] : [];
		});
	if (attempt.kind === 'outbox')
		return attempt.keys.flatMap((key) => {
			const row = state.outbox.get(key);
			return row?.itemId &&
				row.payload.needs_daniel &&
				['needs_daniel', 'blocked'].includes(row.kind)
				? [row.itemId]
				: [];
		});
	if (attempt.kind === 'reminders')
		return attempt.keys.flatMap((key) => {
			const row = state.reminders.get(key);
			return row?.kind === 'flag' ? [row.itemId] : [];
		});
	return [];
}

function parkedRequest(
	state: TrackerNotificationState,
	attempt: DeliveryAttempt,
	options: TrackerNotificationOptions
): boolean {
	const { source } = options;
	const ids =
		attempt.kind === 'scheduled' || attempt.kind === 'reminders'
			? attempt.keys.flatMap((key) => state.reminders.get(key)?.itemId ?? [])
			: askIds(state, attempt);
	const now = options.now();
	return ids.some((id) => parkedUntil(source.item(id)) > now);
}

export function replayState(options: TrackerNotificationOptions) {
	return options.queue.update((state) => {
		const issued = state.inFlight;
		const paused = Boolean(state.paused);
		if (!issued) return { paused };
		if (!issueStillCurrent(state, issued, options) || parkedRequest(state, issued, options)) {
			delete state.inFlight;
			return { paused };
		}
		const asking =
			askIds(state, issued).length > 0 || isScheduledReminderAttempt(state, issued, options.source);
		return {
			issued,
			paused,
			held:
				holdIssued(issued, options, paused) || (asking && pausedForChief(issued, options, paused))
		};
	});
}

function pausedForChief(
	issued: DeliveryAttempt,
	options: TrackerNotificationOptions,
	paused: boolean
) {
	return (
		paused &&
		issued.request.destination.id === options.webhook?.destination.id &&
		issued.request.destination.id !== options.chiefOfStaff?.id
	);
}
