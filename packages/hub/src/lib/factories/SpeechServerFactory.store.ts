import type {
	SpeechQuotaRefund,
	SpeechQuotaReservation,
	SpeechQuotaResult,
	SpeechUsageTarget
} from './SpeechServerFactory.store.types';

export function usageDayKey(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

export async function readDailyUsage({
	db,
	actorId,
	usageDay
}: SpeechUsageTarget): Promise<number> {
	const row = await db
		.prepare('SELECT used_seconds FROM speech_daily_usage WHERE actor_id = ? AND usage_day = ?')
		.bind(actorId, usageDay)
		.first<{ used_seconds: number }>();
	return row?.used_seconds ?? 0;
}

/** Atomically reserves daily seconds if within the actor's UTC-day cap. */
export async function reserveDailyUsage(input: SpeechQuotaReservation): Promise<SpeechQuotaResult> {
	const { db, actorId, usageDay, seconds, limit, now } = input;
	await db
		.prepare(
			`INSERT OR IGNORE INTO speech_daily_usage (actor_id, usage_day, used_seconds, updated_at)
			 VALUES (?, ?, 0, ?)`
		)
		.bind(actorId, usageDay, now)
		.run();
	const updated = await db
		.prepare(
			`UPDATE speech_daily_usage
			 SET used_seconds = used_seconds + ?, updated_at = ?
			 WHERE actor_id = ? AND usage_day = ? AND used_seconds + ? <= ?`
		)
		.bind(seconds, now, actorId, usageDay, seconds, limit)
		.run();
	const usedSeconds = await readDailyUsage({ db, actorId, usageDay });
	return { allowed: updated.meta.changes === 1, usedSeconds };
}

/** Refunds reserved seconds when the upstream provider fails so errors do not burn quota. */
export async function refundDailyUsage({
	db,
	actorId,
	usageDay,
	seconds,
	now
}: SpeechQuotaRefund): Promise<void> {
	await db
		.prepare(
			`UPDATE speech_daily_usage
			 SET used_seconds = MAX(0, used_seconds - ?), updated_at = ?
			 WHERE actor_id = ? AND usage_day = ?`
		)
		.bind(seconds, now, actorId, usageDay)
		.run();
}
