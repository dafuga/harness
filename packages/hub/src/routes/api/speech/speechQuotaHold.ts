import type { SpeechServerFactory } from '../../../lib/factories/SpeechServerFactory';
import { MAX_CLIP_SECONDS } from '../../../lib/factories/SpeechServerFactory';
import type { AvailableOutcome, SpeechHoldOutcome } from './speechQuotaHold.types';
import {
	readDailyUsage,
	readNonOwnerDailyUsage,
	refundDailyUsage,
	refundNonOwnerDailyUsage,
	reserveDailyUsage,
	reserveNonOwnerDailyUsage
} from './speechUsageStore';

export const SHARED_SPEECH_LIMIT_MESSAGE =
	'Shared daily dictation limit reached. Try again tomorrow. No charge was made.';

async function availableSeconds(
	factory: SpeechServerFactory,
	db: D1Database
): Promise<AvailableOutcome> {
	const { usageDay } = factory.target();
	const used = await readDailyUsage({ db, ...factory.target() });
	const actorAvailable = Math.min(MAX_CLIP_SECONDS, factory.limit - used);
	if (actorAvailable < 1) return { ok: false, kind: 'actor-cap', usedSeconds: used };
	if (factory.isOwner || factory.nonOwnerLimit === null)
		return { ok: true, available: actorAvailable };
	const sharedUsed = await readNonOwnerDailyUsage({ db, usageDay });
	const sharedAvailable = Math.min(MAX_CLIP_SECONDS, factory.nonOwnerLimit - sharedUsed);
	if (sharedAvailable < 1) return { ok: false, kind: 'shared-cap', usedSeconds: sharedUsed };
	return { ok: true, available: Math.min(actorAvailable, sharedAvailable) };
}

/** Reserves actor and (for non-owners) shared pool seconds atomically before any paid STT call. */
export async function holdSpeechQuota(
	factory: SpeechServerFactory,
	db: D1Database,
	requestedSeconds: number,
	mock: boolean
): Promise<SpeechHoldOutcome> {
	const budget = await availableSeconds(factory, db);
	if (!budget.ok) return budget;
	const seconds = mock ? requestedSeconds : budget.available;
	const reservation = factory.reservation(seconds);
	if (!reservation) return { ok: false, kind: 'invalid' };
	const quota = await reserveDailyUsage({ db, ...reservation });
	if (!quota.allowed) return { ok: false, kind: 'actor-cap', usedSeconds: quota.usedSeconds };
	const sharedRes = factory.nonOwnerReservation(seconds);
	if (sharedRes) {
		const sharedQuota = await reserveNonOwnerDailyUsage({ db, ...sharedRes });
		if (!sharedQuota.allowed || !factory.nonOwnerHeld(sharedQuota, seconds)) {
			await refundDailyUsage({ db, ...reservation });
			return { ok: false, kind: 'shared-cap', usedSeconds: sharedQuota.usedSeconds };
		}
	}
	return { ok: true, seconds, quota };
}

/** Refunds actor and (for non-owners) shared pool seconds on failure or unused settlement. */
export async function refundSpeechQuota(
	factory: SpeechServerFactory,
	db: D1Database,
	seconds: number
): Promise<void> {
	if (seconds <= 0) return;
	const target = factory.target();
	await refundDailyUsage({ db, ...target, now: factory.now, seconds });
	if (!factory.isOwner) {
		await refundNonOwnerDailyUsage({ db, usageDay: target.usageDay, now: factory.now, seconds });
	}
}
