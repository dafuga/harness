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
	SpeechTranscribeInput,
	SpeechTranscribeResult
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
	// Live callers cannot choose the size of the hold by understating clip length.
	const used = await readDailyUsage({ db, ...factory.target() });
	const available = Math.min(MAX_CLIP_SECONDS, factory.limit - used);
	const denied = (total: number) =>
		json({ error: 'daily-cap-reached', ...factory.usage(total) }, 429);
	if (available < 1) return denied(used);
	const reservation = factory.reservation(resolved.mock ? input.durationSeconds : available);
	if (!reservation) return json({ error: 'invalid-input' }, 400);
	const quota = await reserveDailyUsage({ db, ...reservation });
	if (!quota.allowed) return denied(quota.usedSeconds);
	const correlationId = crypto.randomUUID();
	let result;
	try {
		if (!factory.prepare(reservation.seconds, quota, correlationId))
			throw new SpeechProviderError('provider-unavailable', 503, resolved.mock);
		result = await resolved.provider.transcribe(input);
		if (result.mock !== resolved.mock)
			throw new SpeechProviderError('provider-unavailable', 503, resolved.mock);
	} catch (cause) {
		await refundDailyUsage({ db, ...reservation });
		if (cause instanceof SpeechProviderError)
			return json({ error: cause.code, mock: cause.mock }, cause.status);
		return json({ error: 'provider-unavailable', mock: resolved.mock }, 503);
	}
	return settleTranscript(factory, db, resolved, {
		result,
		held: reservation.seconds,
		used: quota.usedSeconds,
		correlationId
	});
}

// Keep the hold for processed audio that cannot be safely accounted for.
async function settleTranscript(
	factory: SpeechServerFactory,
	db: D1Database,
	resolved: ResolvedSpeechProvider,
	receipt: { result: SpeechTranscribeResult; held: number; used: number; correlationId: string }
): Promise<Response> {
	const { result, held, used, correlationId } = receipt;
	const duration = resolved.mock ? held : result.durationSeconds;
	const unavailable = () => json({ error: 'provider-unavailable', mock: resolved.mock }, 503);
	if (!Number.isFinite(duration) || duration === undefined || duration <= 0) return unavailable();
	if (duration > MAX_CLIP_SECONDS) return json({ error: 'invalid-input' }, 400);
	const seconds = Math.ceil(duration);
	if (seconds > held) return json({ error: 'daily-cap-reached', ...factory.usage(used) }, 429);
	const unused = held - seconds;
	if (unused)
		await refundDailyUsage({ db, ...factory.target(), now: factory.now, seconds: unused });
	const settled = { allowed: true, usedSeconds: await readDailyUsage({ db, ...factory.target() }) };
	const intent = factory.prepare(seconds, settled, correlationId);
	if (!intent) return unavailable();
	const completed = factory.complete(
		intent,
		{ correlationId, result },
		{ correlationId, quota: settled }
	);
	if (!completed) return unavailable();
	return json({ ...completed, provider: resolved.providerName, model: resolved.model });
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
