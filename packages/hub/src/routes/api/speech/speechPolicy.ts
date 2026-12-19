import { SpeechServerFactory, MAX_CLIP_SECONDS } from '../../../lib/factories/SpeechServerFactory';
export {
	DEFAULT_DAILY_LIMIT_SECONDS,
	MAX_CLIP_SECONDS
} from '../../../lib/factories/SpeechServerFactory';
import { SpeechProviderError } from './SpeechProviderError';
import { DEFAULT_OPENAI_MODEL, resolveSpeechProvider } from './speechProviderResolver';
import type {
	ResolvedSpeechProvider,
	SpeechPolicyDeps,
	SpeechTranscribeInput
} from './speech.types';
import { readDailyUsage, refundDailyUsage, reserveDailyUsage } from './speechUsageStore';

export const DEFAULT_SPEECH_MODEL = DEFAULT_OPENAI_MODEL;
const SUPPORTED_LANGUAGES = ['en', 'fr', 'es'] as const;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
	'audio/webm',
	'audio/ogg',
	'audio/mp4',
	'audio/mpeg',
	'audio/wav',
	'audio/x-wav'
]);
const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

function normalizeMime(raw: string): string {
	return raw.split(';')[0]?.trim().toLowerCase() ?? '';
}

function isValidAudio(audio: FormDataEntryValue | null): audio is File {
	if (!(audio instanceof File)) return false;
	if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) return false;
	return ALLOWED_MIME.has(normalizeMime(audio.type));
}

function readOptionalText(form: FormData, key: string): string | undefined {
	const value = form.get(key);
	if (typeof value !== 'string') return undefined;
	return value.trim() || undefined;
}

async function parseTranscribeInput(request: Request): Promise<SpeechTranscribeInput | null> {
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return null;
	}
	const audio = form.get('audio');
	const rawDuration = Number(form.get('durationSeconds'));
	if (!isValidAudio(audio)) return null;
	if (!Number.isFinite(rawDuration) || rawDuration < 1 || rawDuration > MAX_CLIP_SECONDS)
		return null;
	return {
		audio,
		durationSeconds: Math.ceil(rawDuration),
		lang: readOptionalText(form, 'lang'),
		fixture: readOptionalText(form, 'fixture')
	};
}

async function resolveFactory(
	request: Request,
	deps: SpeechPolicyDeps
): Promise<SpeechServerFactory | null> {
	const session = deps.sessions ? await deps.sessions.resolve(request) : null;
	return SpeechServerFactory.authorize(session, deps.now, deps.dailyLimitSeconds);
}

async function handleStatus(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	const factory = await resolveFactory(request, deps);
	const resolved = resolveSpeechProvider(deps);
	if (!factory || !deps.db || !resolved) return json({ available: false });
	const usedSeconds = await readDailyUsage({ db: deps.db, ...factory.target() });
	return json({
		available: true,
		mock: resolved.mock,
		provider: resolved.providerName,
		languages: SUPPORTED_LANGUAGES,
		...factory.usage(usedSeconds),
		maxClipSeconds: MAX_CLIP_SECONDS,
		model: resolved.model
	});
}

async function transcribeWithQuota(
	factory: SpeechServerFactory,
	db: D1Database,
	resolved: ResolvedSpeechProvider,
	input: SpeechTranscribeInput
): Promise<Response> {
	const reservation = factory.reservation(input.durationSeconds);
	if (!reservation) return json({ error: 'invalid-input' }, 400);
	const correlationId = crypto.randomUUID();
	const quota = await reserveDailyUsage({ db, ...reservation });
	const usageReceipt = { correlationId, quota };
	if (!quota.allowed) {
		return json({ error: 'daily-cap-reached', ...factory.usage(quota.usedSeconds) }, 429);
	}
	try {
		const intent = factory.prepare(reservation.seconds, quota, correlationId);
		if (!intent) throw new SpeechProviderError('provider-unavailable', 503, resolved.mock);
		const result = await resolved.provider.transcribe(input);
		const completed = factory.complete(
			intent,
			{ correlationId: intent.correlationId, result },
			usageReceipt
		);
		if (!completed || completed.mock !== resolved.mock)
			throw new SpeechProviderError('provider-unavailable', 503, resolved.mock);
		return json({ ...completed, provider: resolved.providerName, model: resolved.model });
	} catch (cause) {
		await refundDailyUsage({ db, ...reservation });
		if (cause instanceof SpeechProviderError)
			return json({ error: cause.code, mock: cause.mock }, cause.status);
		return json({ error: 'provider-unavailable', mock: resolved.mock }, 503);
	}
}

async function handleTranscribe(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (!deps.origin || request.headers.get('origin') !== deps.origin)
		return json({ error: 'origin-denied' }, 403);
	const factory = await resolveFactory(request, deps);
	if (!factory) return json({ error: 'session-required' }, 401);
	const resolved = resolveSpeechProvider(deps);
	if (!deps.db || !resolved) return json({ error: 'speech-unavailable' }, 503);
	const input = await parseTranscribeInput(request);
	if (!input) return json({ error: 'invalid-input' }, 400);
	return await transcribeWithQuota(factory, deps.db, resolved, input);
}

export async function serveSpeech(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (deps.mock && deps.environment === 'production')
		return json({ error: 'speech-mock-forbidden' }, 500);
	if (request.method === 'GET') return await handleStatus(request, deps);
	if (request.method === 'POST') return await handleTranscribe(request, deps);
	return json({ error: 'not-found' }, 404);
}
