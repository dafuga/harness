export interface QuotaTranscriptRoots {
	claude: readonly string[];
	codex: readonly string[];
	gemini: readonly string[];
}

export interface QuotaAttemptOwner {
	itemId: string;
	model: string;
}
