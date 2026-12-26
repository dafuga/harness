import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import type { SpeechProviderName } from './speech.types';
import { serveSpeech } from './speechPolicy';

function parseProvider(raw: string | undefined): SpeechProviderName | undefined {
	if (raw === 'soniox' || raw === 'groq' || raw === 'openai') return raw;
	return undefined;
}

export function handleSpeech({
	request,
	platform
}: {
	request: Request;
	platform: App.Platform | undefined;
}): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	const parsedLimit =
		config.HARNESS_SPEECH_DAILY_LIMIT_SECONDS !== undefined
			? Number(config.HARNESS_SPEECH_DAILY_LIMIT_SECONDS)
			: undefined;
	const parsedNonOwnerLimit =
		config.HARNESS_SPEECH_NON_OWNER_DAILY_LIMIT_SECONDS !== undefined
			? Number(config.HARNESS_SPEECH_NON_OWNER_DAILY_LIMIT_SECONDS)
			: undefined;
	return serveSpeech(request, {
		environment: config.HARNESS_ENVIRONMENT,
		mock: config.HARNESS_SPEECH_MOCK === '1',
		provider: parseProvider(config.HARNESS_SPEECH_PROVIDER),
		sonioxApiKey: config.HARNESS_SPEECH_SONIOX_API_KEY,
		sonioxModel: config.HARNESS_SPEECH_SONIOX_MODEL,
		groqApiKey: config.HARNESS_SPEECH_GROQ_API_KEY,
		groqModel: config.HARNESS_SPEECH_GROQ_MODEL,
		apiKey: config.HARNESS_SPEECH_OPENAI_API_KEY,
		model: config.HARNESS_SPEECH_OPENAI_MODEL,
		dailyLimitSeconds: parsedLimit,
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		nonOwnerDailyLimitSeconds: parsedNonOwnerLimit,
		origin: config.HARNESS_PUBLIC_ORIGIN,
		sessions: overviewSessions(config),
		db: config.DB,
		now: Date.now()
	});
}
