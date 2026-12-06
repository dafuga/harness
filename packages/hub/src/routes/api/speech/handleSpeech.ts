import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { serveSpeech } from './speechPolicy';

export function handleSpeech({
	request,
	platform
}: {
	request: Request;
	platform: App.Platform | undefined;
}): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	const parsedLimit = config.HARNESS_SPEECH_DAILY_LIMIT_SECONDS
		? Number(config.HARNESS_SPEECH_DAILY_LIMIT_SECONDS)
		: undefined;
	return serveSpeech(request, {
		environment: config.HARNESS_ENVIRONMENT,
		mock: config.HARNESS_SPEECH_MOCK === '1',
		apiKey: config.HARNESS_SPEECH_OPENAI_API_KEY,
		model: config.HARNESS_SPEECH_OPENAI_MODEL,
		dailyLimitSeconds: parsedLimit,
		origin: config.HARNESS_PUBLIC_ORIGIN,
		sessions: overviewSessions(config),
		db: config.DB,
		now: Date.now()
	});
}
