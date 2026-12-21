export interface BuildDesignMatchRound {
	readonly round: number;
	readonly matchPercent: number;
	readonly elapsedMs: number;
	readonly targetPercent: number;
	readonly targetMet: boolean;
	readonly model?: string | null;
	readonly summary?: string | null;
}

export interface BuildDesignMatchData {
	readonly model?: string | null;
	readonly targetPercent: number;
	readonly maxRounds: number;
	readonly status: 'matched' | 'max-rounds-reached' | 'error';
	readonly finalMatchPercent: number;
	readonly totalElapsedMs: number;
	readonly recordedAt?: string | null;
	readonly needsReview?: boolean;
	readonly reviewSummary?: string | null;
	readonly manualLandCommand?: string | null;
	readonly rounds: readonly BuildDesignMatchRound[];
}
