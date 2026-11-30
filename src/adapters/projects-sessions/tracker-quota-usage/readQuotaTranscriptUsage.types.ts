// @harness-uid u_vwgjff4vv5
export interface QuotaTranscriptRoots {
	claude: readonly string[];
	codex: readonly string[];
	gemini: readonly string[];
}

export interface QuotaAttemptOwner {
	itemId: string;
	model: string;
}

export type QuotaProvider = keyof QuotaTranscriptRoots;
