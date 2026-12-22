import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { reserveLimit } from '@dafuga01/factory-runtime/modules/reserveLimit';
import type { SessionRecord } from '../../models/accounts-access/HubAuthStore.types';
import type { SpeechTranscribeResult } from './SpeechServerFactory.types';
import type { SpeechQuotaResult } from './SpeechServerFactory.store.types';
import { usageDayKey } from './SpeechServerFactory.store';

export const DEFAULT_DAILY_LIMIT_SECONDS = 300;
export const MAX_CLIP_SECONDS = 120;
/** A day's total for everyone except the owner, so they can never use up the owner's share. */
export const DEFAULT_SHARED_DAILY_LIMIT_SECONDS = 1800;

const access = checkAccess({
	who: 'signed-in',
	allow: [{ kind: 'browser', resource: 'projects' }]
});

export const clipSeconds = reserveLimit({
	defaultLimit: DEFAULT_DAILY_LIMIT_SECONDS,
	maxLimit: 3600,
	maxPerUse: MAX_CLIP_SECONDS
});

const everyoneElseSeconds = reserveLimit({
	defaultLimit: DEFAULT_SHARED_DAILY_LIMIT_SECONDS,
	maxLimit: 86_400,
	maxPerUse: MAX_CLIP_SECONDS
});

const written = confirmReceipt({ outcomes: ['written'] });

/** Pure decisions for one resolved browser request. No recording or credential enters the factory. */
export class SpeechServerFactory {
	private constructor(
		readonly actorId: string,
		readonly now: number,
		readonly limit: number,
		/** The total shared with every other non-owner; `null` for the owner. */
		readonly sharedLimit: number | null
	) {}

	static authorize(
		session: (Pick<SessionRecord, 'kind' | 'resource'> & { actor: { id: string } }) | null,
		now: number,
		configuredLimit?: number,
		others: { ownerId?: string; configuredLimit?: number } = {}
	) {
		const decision = access(session);
		if (!decision.allowed || !Number.isFinite(now)) return null;
		const limit = clipSeconds.limit(configuredLimit);
		const owner = Boolean(others.ownerId) && decision.actorId === others.ownerId;
		const shared = everyoneElseSeconds.limit(others.configuredLimit);
		if (limit === null || shared === null) return null;
		return new SpeechServerFactory(decision.actorId, now, limit, owner ? null : shared);
	}

	target() {
		return { actorId: this.actorId, usageDay: usageDayKey(this.now) };
	}

	usage(usedSeconds: number) {
		if (!Number.isSafeInteger(usedSeconds) || usedSeconds < 0)
			throw new Error('Invalid speech usage');
		return {
			dailyLimitSeconds: this.limit,
			usedSeconds,
			remainingSeconds: Math.max(0, this.limit - usedSeconds),
			resetAt: usageDayKey(this.now + 86_400_000) + 'T00:00:00.000Z'
		};
	}

	reservation(seconds: number) {
		if (!clipSeconds.amount(seconds)) return null;
		return { ...this.target(), seconds, limit: this.limit, now: this.now };
	}

	/** The host reserves first so simultaneous submissions cannot spend the same seconds. */
	prepare(seconds: number, quota: SpeechQuotaResult, correlationId: string) {
		if (
			!this.reservation(seconds) ||
			!correlationId.trim() ||
			!clipSeconds.held({ allowed: quota.allowed, used: quota.usedSeconds }, seconds, this.limit)
		)
			return null;
		return {
			method: 'POST' as const,
			path: '/api/speech' as const,
			actorId: this.actorId,
			correlationId,
			durationSeconds: seconds,
			...this.usage(quota.usedSeconds)
		};
	}

	private matchesRequest(intent: NonNullable<ReturnType<SpeechServerFactory['prepare']>>) {
		return (
			intent.path === '/api/speech' &&
			intent.method === 'POST' &&
			intent.actorId === this.actorId &&
			intent.dailyLimitSeconds === this.limit &&
			intent.resetAt === this.usage(0).resetAt
		);
	}

	complete(
		intent: NonNullable<ReturnType<SpeechServerFactory['prepare']>>,
		receipt: { correlationId: string; result: SpeechTranscribeResult } | null,
		usageReceipt: { correlationId: string; quota: SpeechQuotaResult } | null
	) {
		if (!receipt || !usageReceipt) return null;
		const proof = written(
			{ receipt, usageReceipt },
			{
				parse: (value) => value as { receipt: typeof receipt; usageReceipt: typeof usageReceipt },
				match: ({ receipt, usageReceipt }) =>
					this.matchesRequest(intent) &&
					intent.correlationId === receipt.correlationId &&
					intent.correlationId === usageReceipt.correlationId &&
					usageReceipt.quota.usedSeconds === intent.usedSeconds &&
					this.prepare(intent.durationSeconds, usageReceipt.quota, intent.correlationId) &&
					typeof receipt.result.text === 'string' &&
					receipt.result.text.trim()
						? 'written'
						: undefined
			}
		);
		if (!proof.confirmed) return null;
		return {
			text: receipt.result.text,
			mock: receipt.result.mock,
			durationSeconds: intent.durationSeconds,
			...this.usage(intent.usedSeconds)
		};
	}
}
