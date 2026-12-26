import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { z } from 'zod';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { reserveLimit } from '@dafuga01/factory-runtime/modules/reserveLimit';
import type { SessionRecord } from '../../models/accounts-access/HubAuthStore.types';
import type { SpeechTranscribeResult } from '../../routes/api/speech/speech.types';
import type { SpeechQuotaResult } from '../../routes/api/speech/speechUsageStore.types';
import { usageDayKey } from '../../routes/api/speech/speechUsageStore';
import type { SpeechAuthorizeOptions, SpeechLimits } from './SpeechServerFactory.types';

export type { SpeechAuthorizeOptions } from './SpeechServerFactory.types';

const confirmTranscript = confirmReceipt({ outcomes: ['transcribed'] });
const speechReceipts = z.object({
	transcript: z.object({
		correlationId: z.string(),
		result: z.object({ text: z.string().refine((text) => !!text.trim()), mock: z.boolean() })
	}),
	usageReceipt: z.object({
		correlationId: z.string(),
		quota: z.object({ allowed: z.boolean(), usedSeconds: z.number().int().nonnegative() })
	})
});

export const DEFAULT_DAILY_LIMIT_SECONDS = 300;
export const DEFAULT_NON_OWNER_DAILY_LIMIT_SECONDS = 1800;
export const MAX_NON_OWNER_DAILY_LIMIT_SECONDS = 36000;
export const MAX_CLIP_SECONDS = 120;

const access = checkAccess({
	who: 'signed-in',
	allow: [{ kind: 'browser', resource: 'projects' }]
});

export const clipSeconds = reserveLimit({
	defaultLimit: DEFAULT_DAILY_LIMIT_SECONDS,
	maxLimit: 3600,
	maxPerUse: MAX_CLIP_SECONDS
});

export const nonOwnerClipSeconds = reserveLimit({
	defaultLimit: DEFAULT_NON_OWNER_DAILY_LIMIT_SECONDS,
	maxLimit: MAX_NON_OWNER_DAILY_LIMIT_SECONDS,
	maxPerUse: MAX_CLIP_SECONDS
});

function assertValidUsage(usedSeconds: number) {
	if (!Number.isSafeInteger(usedSeconds) || usedSeconds < 0)
		throw new Error('Invalid speech usage');
}

function resetTimestamp(now: number) {
	return usageDayKey(now + 86_400_000) + 'T00:00:00.000Z';
}

function buildUsage(limit: number, usedSeconds: number, now: number) {
	assertValidUsage(usedSeconds);
	return {
		dailyLimitSeconds: limit,
		usedSeconds,
		remainingSeconds: Math.max(0, limit - usedSeconds),
		resetAt: resetTimestamp(now)
	};
}

function buildNonOwnerUsage(limit: number | null, usedSeconds: number, now: number) {
	if (limit === null) return null;
	assertValidUsage(usedSeconds);
	return {
		sharedDailyLimitSeconds: limit,
		sharedUsedSeconds: usedSeconds,
		sharedRemainingSeconds: Math.max(0, limit - usedSeconds),
		resetAt: resetTimestamp(now)
	};
}

/** Pure decisions for one resolved browser request. No recording or credential enters the factory. */
export class SpeechServerFactory {
	readonly limit: number;
	readonly isOwner: boolean;
	readonly nonOwnerLimit: number | null;

	private constructor(
		readonly actorId: string,
		readonly now: number,
		limits: SpeechLimits
	) {
		this.limit = limits.limit;
		this.isOwner = limits.isOwner;
		this.nonOwnerLimit = limits.nonOwnerLimit;
	}

	static authorize(
		session: (Pick<SessionRecord, 'kind' | 'resource'> & { actor: { id: string } }) | null,
		now: number,
		configuredLimit?: number,
		options?: SpeechAuthorizeOptions
	) {
		const decision = access(session);
		if (!decision.allowed || !Number.isFinite(now)) return null;
		const limits = resolveSpeechLimits(decision.actorId, configuredLimit, options);
		return limits ? new SpeechServerFactory(decision.actorId, now, limits) : null;
	}

	target() {
		return { actorId: this.actorId, usageDay: usageDayKey(this.now) };
	}

	usage(usedSeconds: number) {
		return buildUsage(this.limit, usedSeconds, this.now);
	}

	nonOwnerUsage(usedSeconds: number) {
		return buildNonOwnerUsage(this.nonOwnerLimit, usedSeconds, this.now);
	}

	reservation(seconds: number) {
		return clipSeconds.amount(seconds)
			? { ...this.target(), seconds, limit: this.limit, now: this.now }
			: null;
	}

	nonOwnerReservation(seconds: number) {
		return !this.isOwner && this.nonOwnerLimit !== null && nonOwnerClipSeconds.amount(seconds)
			? { usageDay: usageDayKey(this.now), seconds, limit: this.nonOwnerLimit, now: this.now }
			: null;
	}

	nonOwnerHeld(quota: SpeechQuotaResult, seconds: number) {
		return (
			this.isOwner ||
			this.nonOwnerLimit === null ||
			nonOwnerClipSeconds.held(
				{ allowed: quota.allowed, used: quota.usedSeconds },
				seconds,
				this.nonOwnerLimit
			)
		);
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
		const { correlationId, durationSeconds, usedSeconds } = intent;
		const confirmed = confirmTranscript(
			{ transcript: receipt, usageReceipt },
			{
				parse: (value) => speechReceipts.safeParse(value).data,
				match: ({ transcript, usageReceipt: usage }) =>
					this.matchesRequest(intent) &&
					correlationId === transcript.correlationId &&
					correlationId === usage.correlationId &&
					usage.quota.usedSeconds === usedSeconds &&
					this.prepare(durationSeconds, usage.quota, correlationId)
						? 'transcribed'
						: undefined
			}
		);
		if (!confirmed.confirmed) return null;
		return {
			...confirmed.receipt.transcript.result,
			durationSeconds: intent.durationSeconds,
			...this.usage(intent.usedSeconds)
		};
	}
}

function resolveSpeechLimits(
	actorId: string,
	configuredLimit?: number,
	options?: SpeechAuthorizeOptions
): SpeechLimits | null {
	const limit = clipSeconds.limit(configuredLimit);
	if (limit === null) return null;
	const ownerId = options?.ownerId?.trim() ?? '';
	const isOwner = Boolean(ownerId && actorId === ownerId);
	const nonOwnerLimit = isOwner
		? null
		: nonOwnerClipSeconds.limit(options?.nonOwnerDailyLimitSeconds);
	return !isOwner && nonOwnerLimit === null ? null : { limit, isOwner, nonOwnerLimit };
}
