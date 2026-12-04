// @harness-uid u_bl6xl2h4a3
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';

const journalGrace = 60_000;
export const urgentQueueGrace = 15 * journalGrace;
const liveRunStates = new Set(['running', 'verifying', 'observed']);

/** Catch urgent work after its launch token is consumed or cleared. Run history spans the fleet. */
export function urgentWorkAlerts(
	store: TrackerPersistenceService,
	runs: TrackerRunReadRepository,
	now: number,
	queuedAlerts: ReadonlySet<string>
) {
	const urgent = store.database
		.prepare(
			`SELECT i.*, ${trackerManualIntakeProjection} FROM items i
			WHERE deleted = 0 AND title IS NOT NULL AND priority = 'urgent'
			AND status IN ('open','in_progress') AND coalesce(kind, 'task') = 'task'
			AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL`
		)
		.all() as TrackerItemRow[];
	return urgent.flatMap((item) => {
		const history = runs.list({ itemId: item.id });
		const alert = urgentWorkAlert(item, history, now, queuedAlerts.has(item.id));
		if (!alert) return [];
		const target = [item.launch_target, item.computer, history.at(-1)?.node, item.created_by].find(
			(host) => host && host !== 'auto'
		);
		return [
			{
				id: item.id,
				kind: urgentQueueAlertKind,
				computer: canonicalNode(target ?? store.node, {}),
				...alert
			}
		];
	});
}

function urgentWorkAlert(
	item: TrackerItemRow,
	history: readonly TrackerListedRun[],
	now: number,
	queueAlert: boolean
) {
	if (queueAlert || history.some(liveRun)) return undefined;
	const hold = trackerScheduleHold(item, now);
	if (hold && !hold.until) return undefined;
	const neverStarted = !history.some(({ started_at }) => started_at != null);
	if (neverStarted && (item.status === 'open' || hold))
		return firstRunAlert(item, history, now, Boolean(hold));
	if (hold?.until)
		return { clock: `pause:${hold.until}`, reason: describeTrackerScheduleHold(hold) };
	return missingRunAlert(item, history, now);
}

function missingRunAlert(item: TrackerItemRow, history: readonly TrackerListedRun[], now: number) {
	if (item.status !== 'in_progress') return undefined;
	const clocks = JSON.parse(item.clocks) as Record<string, string>;
	if (now - trackerClockMilliseconds(clocks.status ?? '') < journalGrace) return undefined;
	if (waitingForLaunch(item, history, clocks.auto ?? '', now)) return undefined;
	return {
		clock: missingRunIdentity(clocks.status, history.at(-1)),
		reason: 'Urgent in-progress item has no live run.'
	};
}

function firstRunAlert(
	item: TrackerItemRow,
	history: readonly TrackerListedRun[],
	now: number,
	held: boolean
) {
	if (item.due && !(Date.parse(item.due) <= now)) return undefined;
	const clocks = JSON.parse(item.clocks) as Record<string, string>;
	if (waitingForLaunch(item, history, clocks.auto ?? '', now)) return undefined;
	const clock = firstRunClock(item, clocks);
	const since = trackerClockMilliseconds(clock);
	if (!since || now - since <= urgentQueueGrace) return undefined;
	const minutes = urgentQueueGrace / journalGrace;
	return {
		clock: `first-run:${clock}`,
		reason: `Urgent task has had no started run for more than ${minutes} minutes${held ? ' (auto-launch paused)' : ''}.`
	};
}

function firstRunClock(item: TrackerItemRow, clocks: Record<string, string>) {
	if (item.auto && clocks.auto) return clocks.auto;
	if (item.due && clocks.due) return clocks.due;
	return clocks.priority ?? clocks.status ?? '';
}

function missingRunIdentity(statusClock = '', latest?: TrackerListedRun) {
	return `missing:${statusClock}:${latest?.node ?? ''}:${latest?.id ?? ''}`;
}

function liveRun({ state, ended_at }: TrackerListedRun) {
	return ended_at == null && liveRunStates.has(state);
}

function waitingForLaunch(
	item: TrackerItemRow,
	history: readonly TrackerListedRun[],
	autoClock: string,
	now: number
): boolean {
	if (
		history.some(
			({ state, queued_at }) =>
				state === 'queued' && queued_at != null && now - queued_at <= urgentQueueGrace
		)
	)
		return true;
	const requestedAt = trackerClockMilliseconds(autoClock);
	return Boolean(
		item.auto &&
		requestedAt &&
		now - requestedAt <= urgentQueueGrace &&
		!history.some(({ auto_token }) => auto_token === item.auto)
	);
}
