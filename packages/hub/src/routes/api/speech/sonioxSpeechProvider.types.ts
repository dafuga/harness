export interface SonioxSpeechOptions {
	apiKey: string;
	model: string;
	languageHints?: readonly string[];
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	pollIntervalMs?: number;
	maxPolls?: number;
}
