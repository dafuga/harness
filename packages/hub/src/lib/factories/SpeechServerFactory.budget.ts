import { readDailyUsage, refundDailyUsage, reserveDailyUsage } from './SpeechServerFactory.store';
import type { SpeechQuotaReservation } from './SpeechServerFactory.store.types';

/** The row that counts what everyone but the owner used on one day. No account has this id. */
export const SHARED_ACTOR_ID = 'shared:everyone-else';

type Who = { actorId: string; usageDay: string };
type Hold = Omit<SpeechQuotaReservation, 'db'>;

/** One person's seconds and, unless they are the owner, the total they share with the rest. */
export function speechBudget(db: D1Database, who: Who, sharedLimit: number | null) {
	const shared = { db, actorId: SHARED_ACTOR_ID, usageDay: who.usageDay };
	const sharedLeft = async () =>
		sharedLimit === null
			? Number.POSITIVE_INFINITY
			: Math.max(0, sharedLimit - (await readDailyUsage(shared)));
	async function refund(seconds: number, now: number) {
		await refundDailyUsage({ db, ...who, seconds, now });
		if (sharedLimit !== null) await refundDailyUsage({ ...shared, seconds, now });
	}
	return {
		sharedLeft,
		refund,
		/** Both holds or neither. `usedSeconds` is always the person's own. */
		async reserve(hold: Hold) {
			const own = await reserveDailyUsage({ db, ...hold });
			if (!own.allowed || sharedLimit === null) return own;
			const total = await reserveDailyUsage({ ...hold, ...shared, limit: sharedLimit });
			if (total.allowed) return own;
			await refundDailyUsage({ db, ...hold });
			return { allowed: false, usedSeconds: own.usedSeconds - hold.seconds };
		}
	};
}
