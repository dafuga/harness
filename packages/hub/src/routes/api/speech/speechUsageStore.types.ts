export interface SpeechUsageTarget {
	db: D1Database;
	actorId: string;
	usageDay: string;
}

export interface SpeechNonOwnerUsageTarget {
	db: D1Database;
	usageDay: string;
}

export interface SpeechQuotaReservation extends SpeechUsageTarget {
	seconds: number;
	limit: number;
	now: number;
}

export interface SpeechNonOwnerQuotaReservation extends SpeechNonOwnerUsageTarget {
	seconds: number;
	limit: number;
	now: number;
}

export interface SpeechQuotaRefund extends SpeechUsageTarget {
	seconds: number;
	now: number;
}

export interface SpeechNonOwnerQuotaRefund extends SpeechNonOwnerUsageTarget {
	seconds: number;
	now: number;
}

export interface SpeechQuotaResult {
	allowed: boolean;
	usedSeconds: number;
}
