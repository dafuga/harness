// @harness-uid u_xba7ieg4je
import { isTrackerPhase4Worker } from '../../../utils/projects-sessions/isTrackerPhase4Worker';
import { clipTrackerText } from './clipTrackerText';
import { trackerStaleDecisionMinutes } from './splitTrackerAsks';
import type {
	TrackerDigest,
	TrackerDigestItem,
	TrackerItem,
	TrackerProjectStatus
} from '../TrackerItemReadRepository.types';
import type {
	TrackerBriefDigest,
	TrackerBriefInProgressItem
} from './formatTrackerBriefDigest.types';

export type { TrackerBriefDigest, TrackerBriefInProgressItem };

const TITLE_LENGTH = 90;
const ACTION_LENGTH = 200;
const PING_LINES_SHOWN = 5;

/** Project a full digest and active in-progress list into the compact brief shape. */
export function buildTrackerBriefDigest(
	digest: TrackerDigest,
	inProgress: readonly TrackerItem[]
): TrackerBriefDigest {
	return {
		generated_at: digest.generated_at,
		local_time: digest.local_time,
		today: digest.today,
		projects: digest.projects,
		in_progress: inProgress.map((item) => ({
			id: item.id,
			title: item.title,
			kind: item.kind,
			priority: item.priority,
			stage: item.stage,
			owner: item.owner,
			agent: item.agent,
			model: item.model,
			computer: item.computer
		})),
		daniel_decisions: digest.daniel_decisions,
		needs_options: digest.needs_options,
		pings: digest.pings,
		to_unblock: digest.to_unblock,
		blocked_on_cos: digest.blocked_on_cos,
		counts: digest.counts
	};
}

/** Render the brief digest: counts per project, in-progress items, and flagged items only. */
export function formatTrackerBriefDigest(brief: TrackerBriefDigest): string {
	return [
		`Tracker digest (brief) - ${brief.local_time}`,
		`PROJECTS (${brief.projects.length})`,
		...(brief.projects.length ? brief.projects.map(projectLine) : ['  (none)']),
		...inProgressSection(brief.in_progress),
		...unblockSection(brief.to_unblock),
		...(brief.blocked_on_cos.length ? blockedOnCosSection(brief.blocked_on_cos) : []),
		...(brief.needs_options.length ? needsOptionsSection(brief.needs_options) : []),
		...(brief.pings.length ? pingSection(brief.pings) : [])
	].join('\n');
}

function projectLine(project: TrackerProjectStatus): string {
	const workers = project.phase4_workers;
	const phase4 = workers.total
		? ` (incl. ${workers.total} Phase 4 workers: ${countText(workers)})`
		: '';
	return `  - ${project.project}: ${countText(project)}${phase4}`;
}

function countText(counts: { in_progress: number; blocked: number; open: number }): string {
	return `${counts.in_progress} in progress, ${counts.blocked} blocked, ${counts.open} open`;
}

function inProgressSection(items: readonly TrackerBriefInProgressItem[]): string[] {
	const others = items.filter((item) => !isWorker(item));
	const workers = items.filter(isWorker);
	return [
		`IN PROGRESS (${items.length})`,
		...others.map(inProgressLine),
		...(workers.length ? [workerLine(workers)] : []),
		...(items.length ? [] : ['  (none)'])
	];
}

function inProgressLine(item: TrackerBriefInProgressItem): string {
	const meta = [
		item.agent,
		item.model,
		item.computer,
		item.priority !== 'normal' ? `priority ${item.priority}` : null
	]
		.filter(Boolean)
		.join('; ');
	const title = clipTrackerText(item.title ?? '', TITLE_LENGTH);
	return `  - [${item.id.slice(0, 6)}] ${title}${meta ? ` (${meta})` : ''}`;
}

function unblockSection(items: readonly TrackerDigestItem[]): string[] {
	return [
		`FLAGGED / To unblock (Daniel) (${items.length}; oldest first; 24h+ is STALE)`,
		...(items.length ? items.map(unblockLine) : ['  (none)'])
	];
}

function unblockLine(item: TrackerDigestItem): string {
	const marks = [
		ageText(item.waiting_minutes),
		item.status === 'done' && 'ITEM DONE, FLAG STILL OPEN',
		item.parked_until && `Parked until ${item.parked_until}`
	].filter(Boolean);
	const title = clipTrackerText(item.title ?? '', TITLE_LENGTH);
	const action = clipTrackerText(unblockAction(item), ACTION_LENGTH);
	return `  - [${item.id.slice(0, 6)}] ${title} - ${action}${marks.length ? ` (${marks.join('; ')})` : ''}`;
}

function unblockAction(item: TrackerDigestItem): string {
	if (!item.needs_daniel) return `blocked: ${item.blocked_reason}`;
	if (item.next_step) return `Next step: ${item.next_step}`;
	if (item.question) return `Q: ${item.question}`;
	return item.blocked_reason ? `blocked: ${item.blocked_reason}` : 'open flag';
}

function blockedOnCosSection(items: readonly TrackerDigestItem[]): string[] {
	return [
		`BLOCKED ON CoS (${items.length}; review, CoS blockers, and done-blocker waiters)`,
		...items.map(unblockLine)
	];
}

function needsOptionsSection(items: readonly TrackerDigestItem[]): string[] {
	return [
		`NEEDS OPTIONS (${items.length}; for Chief of Staff, not shown to Daniel)`,
		...items.map(unblockLine)
	];
}

function pingSection(pings: readonly TrackerDigestItem[]): string[] {
	const others = pings.filter((item) => !isWorker(item));
	const workers = pings.filter(isWorker);
	const shown = others.slice(0, PING_LINES_SHOWN);
	const hidden = others.length - shown.length;
	return [
		`CoS/WORKER PINGS (${pings.length})`,
		...shown.map(
			(item) =>
				`  - [${item.id.slice(0, 6)}] ${clipTrackerText(item.title ?? '', TITLE_LENGTH)} (${ageText(item.waiting_minutes) || 'open'})`
		),
		...(hidden ? [`  ... and ${hidden} more`] : []),
		...(workers.length ? [workerLine(workers)] : [])
	];
}

function isWorker(item: { title: string | null; owner: string | null }): boolean {
	return isTrackerPhase4Worker(item.title, item.owner);
}

function workerLine(workers: readonly { id: string }[]): string {
	return `  - Harness Phase 4 workers (${workers.length}): ${workers.map(({ id }) => id.slice(0, 6)).join(', ')}`;
}

function ageText(minutes: number | undefined): string {
	if (minutes === undefined) return '';
	const hours = Math.floor(minutes / 60);
	const age = hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : shortAge(hours, minutes);
	return `${minutes >= trackerStaleDecisionMinutes ? 'STALE ' : ''}${age} old`;
}

function shortAge(hours: number, minutes: number): string {
	return hours ? `${hours}h` : `${minutes}m`;
}
