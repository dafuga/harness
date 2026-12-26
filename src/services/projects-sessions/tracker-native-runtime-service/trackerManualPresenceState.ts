// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { trackerManualPresenceStatus } from '../../../utils/projects-sessions/trackerManualPresence';
import { manualSessionLiveness } from './trackerManualLiveness';
import type {
	ResolvedManualLiveness,
	WatchdogManualSessionSummary
} from './trackerManualPresenceState.types';

const stopNote = /^\s*stopped:/i;

/**
 * Resolve manual-session liveness from structured `manual_presence` first, falling back to
 * legacy hand-start/heartbeat notes when no structured record supersedes the latest run.
 */
export function resolveManualLiveness(
	item: TrackerItem,
	history: readonly TrackerListedRun[],
	now: number
): ResolvedManualLiveness {
	const after = lastRunAt(history);
	const status = trackerManualPresenceStatus(item.manual_presence, item.id, now);
	if (status.state !== 'none' && status.updatedAt > after) {
		const stoppedAt = latestStopAfter(item, status.updatedAt);
		if (stoppedAt !== null) return { state: 'stopped', stoppedAt };
		return {
			state: status.state === 'fresh' ? 'live' : 'unknown',
			signalAt: status.updatedAt,
			host: status.presence.host,
			expiresAt: status.expiresAt,
			session: status.presence.session,
			summary: status.presence.summary,
			skewed: status.skewed,
			structured: true
		};
	}
	return manualSessionLiveness(item, history, now);
}

/** Structured host tied to the item's manual presence, when recorded at or after `after`. */
export function manualPresenceHost(item: TrackerItem, after = 0): string | undefined {
	const presence = item.manual_presence;
	if (presence?.item_id !== item.id) return undefined;
	const at = Date.parse(presence.updated_at);
	return Number.isFinite(at) && at >= after ? presence.host : undefined;
}

/** Structured manual sessions visible to watchdog dry-run and Chief of Staff inspection. */
export function watchdogManualSessions(
	items: readonly TrackerItem[],
	now: number,
	itemId?: string
): WatchdogManualSessionSummary[] {
	const summaries: WatchdogManualSessionSummary[] = [];
	for (const item of items) {
		if (item.deleted || item.status !== 'in_progress') continue;
		if (itemId && item.id !== itemId) continue;
		const status = trackerManualPresenceStatus(item.manual_presence, item.id, now);
		if (status.state === 'none') continue;
		summaries.push({
			...status.presence,
			state: status.state
		});
	}
	return summaries;
}

function latestStopAfter(item: TrackerItem, after: number): number | null {
	let stoppedAt: number | null = null;
	for (const { at, text } of item.notes_log) {
		const time = Date.parse(at);
		if (time > after && stopNote.test(text)) stoppedAt = time;
	}
	return stoppedAt;
}

function lastRunAt(history: readonly TrackerListedRun[]): number {
	const times = history.flatMap((run) => [run.queued_at, run.started_at, run.ended_at]);
	return Math.max(0, ...times.map((time) => time ?? 0));
}
