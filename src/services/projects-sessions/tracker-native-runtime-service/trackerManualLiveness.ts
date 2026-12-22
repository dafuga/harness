// @harness-uid u_p9manual01
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';

/** Items a recorded manual session binding names, read once for a health pass. */
export function trackerSessionBoundItems(database: SqliteDatabase): ReadonlySet<string> {
	return new Set(
		(
			database.prepare('SELECT v FROM meta WHERE k GLOB ?').all(`${trackerSessionItemPrefix}*`) as {
				v: string;
			}[]
		).map(({ v }) => v)
	);
}

/** A manual desktop session may go this long without recording activity before its liveness expires. */
export const manualLivenessMs = 30 * 60_000;

const manualLaunchNote = /\b(?:hand|manually)[ -]launched\b/i;
const watchdogNote = /^\s*(?:watchdog\b|tracker recovery\b)/i;

export type ManualLiveness =
	| { state: 'none' }
	| { state: 'live' | 'expired'; lastActivityAt: number }
	| { state: 'unknown'; evidenceAt: number | null };

/**
 * Liveness of a manually launched desktop session bound to this item, derived from the
 * session's own recorded notes and area claims. Watchdog-written progress never counts,
 * so recovery attempts cannot keep stale evidence alive.
 */
export function manualSessionLiveness(
	item: TrackerItem,
	now: number,
	sessionBoundItems?: ReadonlySet<string>
): ManualLiveness {
	const evidenceAt = newest(item.notes_log.filter(({ text }) => manualLaunchNote.test(text)));
	const boundBySession = sessionBoundItems?.has(item.id);
	const bound = item.launch_source === 'manual' || boundBySession === true || evidenceAt !== null;
	if (!bound) return { state: 'none' };
	const lastActivityAt = newest(item.notes_log.filter(({ text }) => !watchdogNote.test(text)));
	if (lastActivityAt === null) return { state: 'unknown', evidenceAt };
	return {
		state: now - lastActivityAt < manualLivenessMs ? 'live' : 'expired',
		lastActivityAt
	};
}

function newest(notes: readonly { at: string }[]): number | null {
	let latest: number | null = null;
	for (const { at } of notes) {
		const parsed = Date.parse(at);
		if (Number.isFinite(parsed) && (latest === null || parsed > latest)) latest = parsed;
	}
	return latest;
}
