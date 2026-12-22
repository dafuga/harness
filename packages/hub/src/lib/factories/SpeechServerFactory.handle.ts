import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { SpeechProviderName } from './SpeechServerFactory.types';
import { serveSpeech } from './SpeechServerFactory.serve';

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
	const seconds = (value: string | undefined) => (value === undefined ? undefined : Number(value));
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
		dailyLimitSeconds: seconds(config.HARNESS_SPEECH_DAILY_LIMIT_SECONDS),
		sharedDailyLimitSeconds: seconds(config.HARNESS_SPEECH_SHARED_DAILY_LIMIT_SECONDS),
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		origin: config.HARNESS_PUBLIC_ORIGIN,
		sessions: overviewSessions(config),
		db: config.DB,
		now: Date.now()
	});
}
