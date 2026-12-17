export const LISBON_TIME_ZONE = 'Europe/Lisbon';

const OPENS_AT_HOUR = 8;
const CLOSES_AT_HOUR = 22;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const lisbonFormatter = new Intl.DateTimeFormat('en-GB', {
	timeZone: LISBON_TIME_ZONE,
	hour: 'numeric',
	minute: 'numeric',
	hourCycle: 'h23'
});

function readLisbonHourMinute(now: number): { hour: number; minute: number } {
	const parts = lisbonFormatter.formatToParts(now);
	const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
	const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
	return { hour, minute };
}

/**
 * Epoch ms when today's 08:00–22:00 Europe/Lisbon send window opened,
 * or null when currently inside Lisbon quiet hours (22:00–07:59).
 */
export function lisbonSendWindowStart(now: number): number | null {
	const { hour, minute } = readLisbonHourMinute(now);
	if (hour < OPENS_AT_HOUR || hour >= CLOSES_AT_HOUR) return null;
	return now - ((hour - OPENS_AT_HOUR) * 60 + minute) * MINUTE_MS - (now % MINUTE_MS);
}

/** Returns the next epoch ms when the Europe/Lisbon send window is open (08:00 local). */
export function nextLisbonWindowOpen(now: number): number {
	if (lisbonSendWindowStart(now) !== null) return now;
	const base = now - (now % MINUTE_MS);
	// Step hour by hour across at most 12 hours (covers DST spring-forward/fall-back cleanly).
	for (let offset = 1; offset <= 12; offset++) {
		const probe = base + offset * HOUR_MS;
		const opened = lisbonSendWindowStart(probe);
		if (opened !== null) return opened;
	}
	return base + 10 * HOUR_MS;
}
