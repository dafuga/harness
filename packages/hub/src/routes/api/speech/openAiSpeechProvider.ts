import { SpeechProviderError } from './SpeechProviderError';
import type { OpenAiSpeechOptions } from './openAiSpeechProvider.types';
import type {
	SpeechTranscribeInput,
	SpeechTranscribeResult,
	SpeechTranscriptionProvider
} from './speech.types';

const OPENAI_TRANSCRIPTIONS_URL = 'https://api.openai.com/v1/audio/transcriptions';
const DEFAULT_TIMEOUT_MS = 20_000;

function mapStatusError(status: number): SpeechProviderError {
	if (status === 401 || status === 403) return new SpeechProviderError('provider-auth-failed', 502);
	if (status === 429) return new SpeechProviderError('provider-rate-limited', 429);
	if (status === 408 || status === 504) return new SpeechProviderError('provider-timeout', 504);
	return new SpeechProviderError('provider-unavailable', 503);
}

function buildBody(input: SpeechTranscribeInput, model: string): FormData {
	const body = new FormData();
	body.set('file', input.audio, input.audio.name || 'clip.webm');
	body.set('model', model);
	const language = input.lang?.split('-')[0]?.trim();
	if (language && /^[a-z]{2,3}$/i.test(language)) body.set('language', language.toLowerCase());
	return body;
}

export function createOpenAiSpeechProvider(
	options: OpenAiSpeechOptions
): SpeechTranscriptionProvider {
	const fetchImpl = options.fetchImpl ?? fetch;
	const endpointUrl = options.endpointUrl ?? OPENAI_TRANSCRIPTIONS_URL;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	return {
		async transcribe(input: SpeechTranscribeInput): Promise<SpeechTranscribeResult> {
			let response: Response;
			try {
				response = await fetchImpl(endpointUrl, {
					method: 'POST',
					headers: { authorization: `Bearer ${options.apiKey}` },
					body: buildBody(input, options.model),
					signal: AbortSignal.timeout(timeoutMs)
				});
			} catch (cause) {
				const isTimeout = cause instanceof Error && cause.name === 'TimeoutError';
				throw new SpeechProviderError(
					isTimeout ? 'provider-timeout' : 'provider-unavailable',
					isTimeout ? 504 : 503
				);
			}
			if (!response.ok) throw mapStatusError(response.status);
			const payload = (await response.json()) as { text?: unknown };
			const text = typeof payload.text === 'string' ? payload.text.trim() : '';
			if (!text) throw new SpeechProviderError('no-speech', 422);
			return { text, mock: false };
		}
	};
}
