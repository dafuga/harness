// @harness-uid u_xba7ieg4je
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import {
	trackerPersonalAgent,
	trackerPlanLaunchHold,
	trackerUnattendedHold
} from '../../../utils/projects-sessions/trackerUnattendedHold';
import type {
	TrackerDigestGroups,
	TrackerDigestItem,
	TrackerItemRow
} from '../TrackerItemReadRepository.types';
import type { TrackerRunReadRepository } from '../TrackerRunReadRepository';
import { openLaunchHold } from './serializeTrackerItem';
import { launchRequestedAt } from './stampTrackerTime';

export function groupTrackerLaunches(
	groups: TrackerDigestGroups,
	row: TrackerItemRow,
	item: TrackerDigestItem,
	{ nowMs, runs }: { nowMs: number; runs: TrackerRunReadRepository }
) {
	if (row.status !== 'open' && row.status !== 'in_progress') return;
	if (isTrackerAwaitingAnswer({ ...row, review_status: row.chief_review })) return;

	const held = digestLaunchHold(row, item, nowMs);
	if (held) {
		groups.launch_holds.push(held);
		return;
	}
	const open = untimedOpenWork(row);
	if (!row.auto && !open) return;
	const history = runs.list({ itemId: row.id });
	const queued = queuedLaunch(row, item, nowMs, history);
	if (queued) groups.queued.push(queued);
	else if (
		open &&
		!history.some(({ state, ended_at }) => state !== 'finished' && ended_at === null)
	) {
		groups.open_not_queued.push(item);
	}
}

function digestLaunchHold(row: TrackerItemRow, item: TrackerDigestItem, now: number) {
	return row.auto && row.kind === 'plan'
		? { ...item, reason: trackerPlanLaunchHold, until: null }
		: openLaunchHold(row, item, now);
}

function untimedOpenWork(row: TrackerItemRow): boolean {
	return (
		row.status === 'open' &&
		(row.kind ?? 'task') === 'task' &&
		!row.due &&
		!row.remind_at &&
		!row.every &&
		!trackerPersonalAgent(row.agent) &&
		!trackerUnattendedHold({ ...row, title: row.title ?? '' })
	);
}

function queuedLaunch(
	row: TrackerItemRow,
	item: TrackerDigestItem,
	now: number,
	history: ReturnType<TrackerRunReadRepository['list']>
) {
	if (!row.auto) return undefined;
	const attempts = history.filter((run) => run.auto_token === row.auto);
	if (attempts.length && attempts.every((run) => run.state !== 'queued')) return undefined;
	const at = launchRequestedAt(row, now);
	return {
		...item,
		requested_at: new Date(at).toISOString(),
		waiting_minutes: Math.max(0, Math.floor((now - at) / 60_000)),
		computer: row.launch_target ?? row.computer
	};
}
