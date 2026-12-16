import { SpeechProviderError } from './SpeechProviderError';
import { DEFAULT_OPENAI_MODEL, resolveSpeechProvider } from './speechProviderResolver';
import type {
	ResolvedSpeechProvider,
	SpeechPolicyDeps,
	SpeechTranscribeInput
} from './speech.types';
import {
	readDailyUsage,
	refundDailyUsage,
	reserveDailyUsage,
	usageDayKey
} from './speechUsageStore';

export const DEFAULT_SPEECH_MODEL = DEFAULT_OPENAI_MODEL;
export const DEFAULT_DAILY_LIMIT_SECONDS = 300;
export const MAX_CLIP_SECONDS = 120;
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

function dailyLimit(value: number | undefined): number {
	if (!value || !Number.isFinite(value) || value < 1) return DEFAULT_DAILY_LIMIT_SECONDS;
	return Math.min(Math.floor(value), 3600);
}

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

async function resolveBrowserActor(
	request: Request,
	deps: SpeechPolicyDeps
): Promise<string | null> {
	const session = deps.sessions ? await deps.sessions.resolve(request) : null;
	return session?.kind === 'browser' ? session.actor.id : null;
}

async function handleStatus(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	const actorId = await resolveBrowserActor(request, deps);
	const resolved = resolveSpeechProvider(deps);
	if (!actorId || !deps.db || !resolved) return json({ available: false });
	const limit = dailyLimit(deps.dailyLimitSeconds);
	const usedSeconds = await readDailyUsage({
		db: deps.db,
		actorId,
		usageDay: usageDayKey(deps.now)
	});
	return json({
		available: true,
		mock: resolved.mock,
		provider: resolved.providerName,
		languages: SUPPORTED_LANGUAGES,
		dailyLimitSeconds: limit,
		usedSeconds,
		remainingSeconds: Math.max(0, limit - usedSeconds),
		maxClipSeconds: MAX_CLIP_SECONDS,
		model: resolved.model
	});
}

async function transcribeWithQuota(
	context: {
		db: D1Database;
		actorId: string;
		limit: number;
		now: number;
		resolved: ResolvedSpeechProvider;
	},
	input: SpeechTranscribeInput
): Promise<Response> {
	const usageDay = usageDayKey(context.now);
	const quota = await reserveDailyUsage({
		db: context.db,
		actorId: context.actorId,
		usageDay,
		seconds: input.durationSeconds,
		limit: context.limit,
		now: context.now
	});
	if (!quota.allowed) {
		return json(
			{
				error: 'daily-cap-reached',
				dailyLimitSeconds: context.limit,
				usedSeconds: quota.usedSeconds,
				remainingSeconds: Math.max(0, context.limit - quota.usedSeconds)
			},
			429
		);
	}
	try {
		const result = await context.resolved.provider.transcribe(input);
		return json({
			text: result.text,
			durationSeconds: input.durationSeconds,
			usedSeconds: quota.usedSeconds,
			remainingSeconds: Math.max(0, context.limit - quota.usedSeconds),
			dailyLimitSeconds: context.limit,
			provider: context.resolved.providerName,
			model: context.resolved.model,
			mock: result.mock
		});
	} catch (cause) {
		await refundDailyUsage({
			db: context.db,
			actorId: context.actorId,
			usageDay,
			seconds: input.durationSeconds,
			now: context.now
		});
		if (cause instanceof SpeechProviderError)
			return json({ error: cause.code, mock: cause.mock }, cause.status);
		return json({ error: 'provider-unavailable', mock: context.resolved.mock }, 503);
	}
}

async function handleTranscribe(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (!deps.origin || request.headers.get('origin') !== deps.origin)
		return json({ error: 'origin-denied' }, 403);
	const actorId = await resolveBrowserActor(request, deps);
	if (!actorId) return json({ error: 'session-required' }, 401);
	const resolved = resolveSpeechProvider(deps);
	if (!deps.db || !resolved) return json({ error: 'speech-unavailable' }, 503);
	const input = await parseTranscribeInput(request);
	if (!input) return json({ error: 'invalid-input' }, 400);
	return await transcribeWithQuota(
		{
			db: deps.db,
			actorId,
			limit: dailyLimit(deps.dailyLimitSeconds),
			now: deps.now,
			resolved
		},
		input
	);
}

export async function serveSpeech(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (deps.mock && deps.environment === 'production')
		return json({ error: 'speech-mock-forbidden' }, 500);
	if (request.method === 'GET') return await handleStatus(request, deps);
	if (request.method === 'POST') return await handleTranscribe(request, deps);
	return json({ error: 'not-found' }, 404);
}
