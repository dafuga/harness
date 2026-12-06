import { SpeechProviderError } from './SpeechProviderError';
import type {
	SpeechTranscribeInput,
	SpeechTranscribeResult,
	SpeechTranscriptionProvider
} from './speech.types';

const DEFAULT_TRANSCRIPT = 'Ship the paid speech fallback after checking the daily cap.';

const FAILURE_FIXTURES: Record<string, { code: SpeechProviderError['code']; status: number }> = {
	empty: { code: 'no-speech', status: 422 },
	'rate-limited': { code: 'provider-rate-limited', status: 429 },
	unavailable: { code: 'provider-unavailable', status: 503 },
	timeout: { code: 'provider-timeout', status: 504 }
};

/** Deterministic, network-free mock provider used when HARNESS_SPEECH_MOCK=1 outside production. */
export function createMockSpeechProvider(
	log: (message: string) => void = (message) => console.info(message)
): SpeechTranscriptionProvider {
	return {
		async transcribe(input: SpeechTranscribeInput): Promise<SpeechTranscribeResult> {
			const fixture = input.fixture?.trim() || 'default';
			log(`[speech][MOCK] transcribe fixture=${fixture} duration=${input.durationSeconds}s`);
			const failure = FAILURE_FIXTURES[fixture];
			if (failure) throw new SpeechProviderError(failure.code, failure.status, true);
			return { text: DEFAULT_TRANSCRIPT, mock: true };
		}
	};
}
