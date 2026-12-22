import { createMockSpeechProvider } from './SpeechServerFactory.mock';
import { createOpenAiSpeechProvider } from './SpeechServerFactory.openAi';
import { createSonioxSpeechProvider } from './SpeechServerFactory.soniox';
import type {
	ResolvedSpeechProvider,
	SpeechPolicyDeps,
	SpeechProviderName
} from './SpeechServerFactory.types';

export const DEFAULT_SONIOX_MODEL = 'stt-async-v6';
export const DEFAULT_GROQ_MODEL = 'whisper-large-v3-turbo';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini-transcribe';
const GROQ_TRANSCRIPTIONS_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

interface CandidateProvider {
	provider: SpeechProviderName;
	apiKey: string;
	model: string;
}

function buildLive(
	candidate: CandidateProvider,
	deps: SpeechPolicyDeps
): ResolvedSpeechProvider['provider'] {
	const { provider, apiKey, model } = candidate;
	if (deps.createLiveProvider) return deps.createLiveProvider(apiKey, model, provider);
	if (provider === 'soniox') return createSonioxSpeechProvider({ apiKey, model });
	if (provider === 'groq') {
		return createOpenAiSpeechProvider({ apiKey, model, endpointUrl: GROQ_TRANSCRIPTIONS_URL });
	}
	return createOpenAiSpeechProvider({ apiKey, model });
}

function configuredCandidates(deps: SpeechPolicyDeps): CandidateProvider[] {
	const entries: Array<[SpeechProviderName, string | undefined, string]> = [
		['soniox', deps.sonioxApiKey, deps.sonioxModel?.trim() || DEFAULT_SONIOX_MODEL],
		['groq', deps.groqApiKey, deps.groqModel?.trim() || DEFAULT_GROQ_MODEL],
		['openai', deps.apiKey, deps.model?.trim() || DEFAULT_OPENAI_MODEL]
	];
	return entries.flatMap(([provider, rawKey, model]) => {
		const apiKey = rawKey?.trim();
		return apiKey ? [{ provider, apiKey, model }] : [];
	});
}

function pickProvider(deps: SpeechPolicyDeps): CandidateProvider | null {
	const candidates = configuredCandidates(deps);
	if (deps.provider) return candidates.find((entry) => entry.provider === deps.provider) ?? null;
	return candidates[0] ?? null;
}

/** Resolves mock or live STT provider; mock always wins outside production with zero live calls. */
export function resolveSpeechProvider(deps: SpeechPolicyDeps): ResolvedSpeechProvider | null {
	if (deps.mock) {
		return {
			provider: createMockSpeechProvider(deps.log),
			providerName: 'mock',
			model: 'mock-stt',
			mock: true
		};
	}
	const picked = pickProvider(deps);
	if (!picked) return null;
	return {
		provider: buildLive(picked, deps),
		providerName: picked.provider,
		model: picked.model,
		mock: false
	};
}
