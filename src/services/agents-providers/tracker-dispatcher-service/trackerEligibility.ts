// @harness-uid u_rzpjc6wqqy
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';

/**
 * Next instant automatic requests may proceed past the due, start and parked gates, or null
 * when every gate is already reached. A date-only due is eligible from its local midnight.
 */
export function trackerEligibilityAt(
	gates: { due?: string | null; start?: string | null; parkedUntil?: number | null },
	now: number,
	timezone: string = trackerTimeZone
): number | null {
	const future = [
		gates.start ? dueEligibleAt(gates.start, timezone) : NaN,
		gates.parkedUntil ?? NaN,
		gates.due ? dueEligibleAt(gates.due, timezone) : NaN
	].filter((at) => Number.isFinite(at) && at > now);
	return future.length ? Math.max(...future) : null;
}

function dueEligibleAt(due: string, timezone: string): number {
	if (due.length !== 10) return Date.parse(due);
	const desired = Date.parse(`${due}T00:00:00.000Z`);
	if (!Number.isFinite(desired)) return NaN;
	let at = desired;
	for (let attempt = 0; attempt < 2; attempt++) at = desired - (zonedWallAt(at, timezone) - at);
	return at;
}

function zonedWallAt(instant: number, timezone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: timezone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(instant);
	const part = (type: string) => Number(parts.find(({ type: name }) => name === type)?.value);
	return Date.UTC(
		part('year'),
		part('month') - 1,
		part('day'),
		part('hour'),
		part('minute'),
		part('second')
	);
}
