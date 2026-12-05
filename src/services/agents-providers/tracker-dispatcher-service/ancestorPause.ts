// @harness-uid u_rzpjc6wqqy
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type {
	TrackerAncestorFields,
	TrackerAncestorHold,
	TrackerAncestorPause
} from './ancestorPause.types';
import type { TrackerLaunchIntent } from '../TrackerDispatcherService.types';

// A blocked reason that declares a pause, not one that merely mentions a paused thing.
const declaredPause =
	/(?:^|:\s*)paused\b|\bpaused (?:by|with) (?:Daniel|CoS|Chief of Staff|parent)\b|\bDaniel['’]s\b[^.:;]{0,30}\bpause\b/i;

/** Read whether an ancestor's own state stops the tracker launching its descendants. */
export function trackerAncestorPause(
	row: TrackerAncestorFields,
	now: number
): TrackerAncestorPause | null {
	const clocks = JSON.parse(row.clocks) as Record<string, string>;
	const since = (...fields: string[]) =>
		Math.max(0, ...fields.map((field) => trackerClockMilliseconds(clocks[field] ?? '') || 0));
	if (row.status === 'blocked' && declaredPause.test(row.blocked_reason ?? ''))
		return { state: 'paused', since: since('status', 'blocked_reason') };
	if (Date.parse(row.parked_until ?? '') > now)
		return { state: 'parked', since: since('parked_until') };
	return Number(row.schedule_never) === 1
		? { state: 'set to never auto-launch', since: since('schedule_never') }
		: null;
}

/** The item note that records why the tracker skipped a launch. */
export function trackerAncestorSkipNote(reason: string): string {
	return `auto-launch skipped: ${reason}. Only a new tracker launch starts it while that holds.`;
}

/**
 * A stopped ancestor holds every launch the tracker starts itself. A `tracker launch` made after the
 * ancestor stopped passes, as do the retries and recovery of that launch.
 */
export function ancestorLaunchHold(
	item: { ancestorHold?: TrackerAncestorHold },
	source?: TrackerLaunchIntent['source']
): string | null {
	const hold = item.ancestorHold;
	const explicit = source === 'manual' || source === 'recovery';
	if (!hold || (explicit && !hold.sinceLaunch)) return null;
	return hold.reason;
}
