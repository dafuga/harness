export interface OpenAiSpeechOptions {
	apiKey: string;
	model: string;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
}
