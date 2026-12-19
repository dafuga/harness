import { homeProviderReadingIsStale } from './homeProviderPayload';
import type { HomeLimit, HomeSubscription } from './hubHome.types';

function newest(readings: HomeSubscription[], now: number) {
	const subscriptions = new Map<string, HomeSubscription>();
	for (const reading of readings) {
		const key = JSON.stringify([reading.provider, reading.id]);
		const previous = subscriptions.get(key);
		if (!previous || newer(reading, previous, now)) subscriptions.set(key, reading);
	}
	return [...subscriptions.values()];
}

function newer(a: HomeSubscription, b: HomeSubscription, now: number) {
	const at = Date.parse(a.readAt);
	const before = Date.parse(b.readAt);
	return (
		Number.isFinite(at) && at <= now && (!Number.isFinite(before) || before > now || at > before)
	);
}

function measured(limit: HomeLimit | undefined, now: number) {
	if (!limit || !Number.isFinite(limit.left) || limit.left < 0 || limit.left > 100) return null;
	if (limit.resetsAt !== null && !(Date.parse(limit.resetsAt) > now)) return null;
	return limit;
}

function breakdown(sub: HomeSubscription, now: number) {
	const stale = homeProviderReadingIsStale(sub.readAt, now);
	const limits = stale ? [] : sub.limits;
	const week = measured(
		limits.find((l) => l.id === 'weekly'),
		now
	);
	const session = measured(
		limits.find((l) => l.id === 'session'),
		now
	);
	return {
		provider: sub.provider,
		stale,
		weekly: week?.left ?? null,
		session: session?.left ?? null,
		weeklyReset: week?.resetsAt ?? null,
		sessionReset: session?.resetsAt ?? null
	};
}

/** Input has already passed the owner's session and snapshot checks. Never return account labels. */
export function quotaSummary(readings: HomeSubscription[] | null, now: number) {
	const rows = newest(readings ?? [], now).map((sub) => breakdown(sub, now));
	const weekly = rows.flatMap((row) => (row.weekly === null ? [] : [row.weekly]));
	const left = weekly.length ? Math.round(weekly.reduce((a, b) => a + b, 0) / weekly.length) : null;
	return { left, low: weekly.some((n) => n < 20), rows };
}
