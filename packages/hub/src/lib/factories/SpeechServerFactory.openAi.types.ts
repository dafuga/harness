export interface OpenAiSpeechOptions {
	apiKey: string;
	model: string;
	endpointUrl?: string;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
}
