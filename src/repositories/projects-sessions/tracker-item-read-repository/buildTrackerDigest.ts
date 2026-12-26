// @harness-uid u_xba7ieg4je
import { trackerItemPriority } from '../../../utils/projects-sessions/trackerItemPriority';
import {
	readTrackerManualPresence,
	trackerManualPresenceStatus
} from '../../../utils/projects-sessions/trackerManualPresence';
import type {
	TrackerDigest,
	TrackerDigestGroups,
	TrackerDigestItem,
	TrackerDigestManualSession,
	TrackerItemRow
} from '../TrackerItemReadRepository.types';
import { trackerChaseFields, trackerAskFields } from './serializeTrackerItem';
import { trackerPlanningStage } from '../../../utils/projects-sessions/trackerPlanning';
import { listBlockedOnCos } from './listBlockedOnCos';
import { splitTrackerAsks, listTrackerUnblocks, isStaleDecision } from './splitTrackerAsks';
import { trackerReviewStatus } from './trackerAnswerFields';
import { readChiefReview } from '../tracker-operation-repository/chiefReviewFields';
import { stampTrackerTime } from './stampTrackerTime';
import type { TrackerDigestSources } from './buildTrackerDigest.types';
import { recurringDigestProblem } from './recurringDigestProblem';
import { groupTrackerLaunches } from './groupTrackerLaunches';

/** Group active items by the configured calendar day and current recurring outcome. */
export function buildTrackerDigest(
	rows: TrackerItemRow[],
	nowMs: number,
	timeZone: string,
	sources: TrackerDigestSources
): TrackerDigest {
	const { runs, projects, doneIds } = sources;
	const localTime = stampTrackerTime(nowMs, timeZone);
	const [today] = localTime.split(' ');
	const groups: TrackerDigestGroups = {
		blocked: [],
		needs_daniel: [],
		daniel_decisions: [],
		pings: [],
		needs_options: [],
		overdue: [],
		due_today: [],
		recurring_missed: [],
		chased_7d: [],
		queued: [],
		open_not_queued: [],
		launch_holds: []
	};
	const itemsById = new Map<string, TrackerDigestItem>();
	const manualSessions: TrackerDigestManualSession[] = [];
	for (const row of rows) {
		const item = summarize(row, nowMs);
		itemsById.set(row.id, item);
		followThrough(groups, item, nowMs);
		if (digestActive(row, nowMs)) {
			groupActive(groups, row, item, { today, timeZone });
			groupTrackerLaunches(groups, row, item, { nowMs, runs });
			const manual = digestManualSession(row, item, nowMs);
			if (manual) manualSessions.push(manual);
		}
	}
	splitTrackerAsks(groups);
	groups.chased_7d.sort((a, b) => (b.chased_at ?? '').localeCompare(a.chased_at ?? ''));
	groups.queued.sort((a, b) => a.requested_at.localeCompare(b.requested_at));
	const toUnblock = listTrackerUnblocks(groups);
	const blockedOnCos = listBlockedOnCos(rows, itemsById, doneIds);
	return {
		generated_at: new Date(nowMs).toISOString(),
		local_time: `${localTime} ${timeZone}`,
		today,
		...groups,
		...(manualSessions.length ? { manual_sessions: manualSessions } : {}),
		projects,
		to_unblock: toUnblock,
		blocked_on_cos: blockedOnCos,
		counts: digestCounts(groups, projects.length, toUnblock.length, blockedOnCos.length)
	};
}

function digestCounts(
	groups: TrackerDigestGroups,
	projects: number,
	to_unblock: number,
	blocked_on_cos: number
) {
	return {
		...(Object.fromEntries(
			Object.entries(groups).map(([key, items]) => [key, items.length])
		) as Record<keyof TrackerDigestGroups, number>),
		stale_decisions: groups.daniel_decisions.filter(isStaleDecision).length,
		projects,
		to_unblock,
		blocked_on_cos
	};
}

function followThrough(groups: TrackerDigestGroups, item: TrackerDigestItem, nowMs: number) {
	const chasedAt = Date.parse(item.chased_at ?? '');
	if (chasedAt <= nowMs && chasedAt >= nowMs - 7 * 86_400_000) groups.chased_7d.push(item);
	if (item.needs_daniel) groups.needs_daniel.push(item);
}

function groupActive(
	groups: TrackerDigestGroups,
	row: TrackerItemRow,
	item: TrackerDigestItem,
	{ today, timeZone }: { today: string; timeZone: string }
) {
	if (row.status === 'blocked') groups.blocked.push(item);
	if (row.every) {
		const problem = recurringDigestProblem(row, row.every, item, timeZone);
		if (problem) groups.recurring_missed.push(problem);
	} else if (row.due) {
		const day =
			row.due.length === 10
				? row.due
				: stampTrackerTime(Date.parse(row.due), timeZone).split(' ')[0];
		if (day < today) groups.overdue.push(item);
		if (day === today) groups.due_today.push(item);
	}
}

function digestManualSession(
	row: TrackerItemRow,
	item: TrackerDigestItem,
	nowMs: number
): TrackerDigestManualSession | undefined {
	if (row.status !== 'in_progress') return undefined;
	const presence = readTrackerManualPresence(row.manual_presence ?? null);
	const status = trackerManualPresenceStatus(presence, row.id, nowMs);
	if (status.state === 'none') return undefined;
	return { ...item, manual_presence: { ...status.presence, state: status.state } };
}

function digestActive(row: TrackerItemRow, now: number): boolean {
	return (
		row.status !== 'done' &&
		row.status !== 'ignored' &&
		!(Date.parse(row.remind_at ?? '') > now) &&
		!(Date.parse(row.parked_until ?? '') > now)
	);
}
function summarize(row: TrackerItemRow, now: number): TrackerDigestItem {
	const needsDaniel = row.status !== 'ignored' && Boolean(row.needs_daniel) && !row.resolved;
	const review = readChiefReview(row.chief_review);
	return {
		id: row.id,
		kind: row.kind,
		priority: trackerItemPriority(row.priority, 'normal'),
		title: row.title,
		status: row.status,
		stage: trackerPlanningStage(row),
		blocked_reason: row.status === 'blocked' ? row.blocked_reason : null,
		needs_daniel: needsDaniel,
		...(review && { review_status: trackerReviewStatus(review.mode) }),
		...(row.next_step && {
			next_step: row.next_step,
			...(row.project && { project: row.project })
		}),
		...(row.parked_until &&
			Date.parse(row.parked_until) > now && { parked_until: row.parked_until }),
		...trackerChaseFields(row),
		due: row.due,
		...(row.remind_at && { remind_at: row.remind_at }),
		owner: row.owner,
		agent: row.agent,
		question: row.question,
		...trackerAskFields(row, needsDaniel, now),
		created_by: row.created_by,
		updated_at: row.updated_at
	};
}
