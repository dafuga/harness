export interface SpeechAuthorizeOptions {
	ownerId?: string;
	nonOwnerDailyLimitSeconds?: number;
}

export interface SpeechLimits {
	limit: number;
	isOwner: boolean;
	nonOwnerLimit: number | null;
}
