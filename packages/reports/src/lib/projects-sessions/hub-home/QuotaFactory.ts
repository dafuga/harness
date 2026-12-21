import { homeProviderReadingIsStale } from './homeProviderPayload';
import type { HomeLimit, HomeSubscription } from './hubHome.types';

export const QUOTA_PROVIDERS = ['claude', 'codex', 'gemini', 'meta'] as const;
export type QuotaProvider = (typeof QUOTA_PROVIDERS)[number];
export type QuotaReadingStatus = 'available' | 'stale' | 'not-measured';
export type QuotaReading = Omit<HomeSubscription, 'provider'> & { provider: QuotaProvider };

const knownProviders = new Set<string>(QUOTA_PROVIDERS);

function newest<T extends QuotaReading>(readings: T[], now: number) {
	const subscriptions = new Map<string, T>();
	for (const reading of readings) {
		if (!knownProviders.has(reading.provider)) continue;
		const key = JSON.stringify([reading.provider, reading.id]);
		const previous = subscriptions.get(key);
		if (!previous || newer(reading, previous, now)) subscriptions.set(key, reading);
	}
	return [...subscriptions.values()];
}

function newer(a: QuotaReading, b: QuotaReading, now: number) {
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

function readingStatus(stale: boolean, hasMeasurement: boolean): QuotaReadingStatus {
	if (stale) return 'stale';
	return hasMeasurement ? 'available' : 'not-measured';
}

function matchesWindowLabel(limit: HomeLimit, id: 'weekly' | 'session'): boolean {
	if (id === 'weekly') return /^weekly(\s*·\s*all models)?$/i.test(limit.label.trim());
	return /^5-hour\b/i.test(limit.label.trim());
}

function measuredLimit(limits: HomeLimit[], id: 'weekly' | 'session', now: number) {
	const found = limits.find((l) => l.id === id) ?? limits.find((l) => matchesWindowLabel(l, id));
	return measured(found, now);
}

function breakdown(sub: QuotaReading, now: number) {
	const stale = homeProviderReadingIsStale(sub.readAt, now);
	const limits = stale ? [] : sub.limits;
	const week = measuredLimit(limits, 'weekly', now);
	const session = measuredLimit(limits, 'session', now);
	const weekly = week ? week.left : null;
	const sessionLeft = session ? session.left : null;
	return {
		provider: sub.provider,
		status: readingStatus(
			stale,
			[weekly, sessionLeft].some((n) => n !== null)
		),
		stale,
		weekly,
		session: sessionLeft,
		weeklyReset: week ? week.resetsAt : null,
		sessionReset: session ? session.resetsAt : null
	};
}

/** Input has already passed the owner's session and snapshot checks. Never return account labels. */
export function quotaSummary(readings: QuotaReading[] | null, now: number) {
	const rows = newest(readings ?? [], now).map((sub) => breakdown(sub, now));
	const weekly = rows.flatMap((row) => (row.weekly === null ? [] : [row.weekly]));
	const left = weekly.length ? Math.round(weekly.reduce((a, b) => a + b, 0) / weekly.length) : null;
	const seen = new Set(rows.map((row) => row.provider));
	const missing = QUOTA_PROVIDERS.filter((provider) => !seen.has(provider));
	return { left, low: weekly.some((n) => n < 20), rows, missing };
}

export function quotaForHome(
	local: HomeSubscription[] | null | undefined,
	published: HomeSubscription[] | null | undefined,
	now: number
): HomeSubscription[] | null {
	if (!published?.length) return local ?? published ?? null;
	// The private publisher and the linked snapshot refresh independently.
	// Keep the owner's newest reading per subscription without changing work freshness.
	return newest([...(local ?? []), ...published], now);
}
