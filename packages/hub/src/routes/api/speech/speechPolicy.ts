import { createMockSpeechProvider } from './mockSpeechProvider';
import { createOpenAiSpeechProvider } from './openAiSpeechProvider';
import { SpeechProviderError } from './SpeechProviderError';
import type {
	SpeechPolicyDeps,
	SpeechTranscribeInput,
	SpeechTranscriptionProvider
} from './speech.types';
import {
	readDailyUsage,
	refundDailyUsage,
	reserveDailyUsage,
	usageDayKey
} from './speechUsageStore';

export const DEFAULT_SPEECH_MODEL = 'gpt-4o-mini-transcribe';
export const DEFAULT_DAILY_LIMIT_SECONDS = 300;
export const MAX_CLIP_SECONDS = 120;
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

function resolveProvider(
	deps: SpeechPolicyDeps,
	model: string
): { provider: SpeechTranscriptionProvider; mock: boolean } | null {
	if (deps.mock) return { provider: createMockSpeechProvider(deps.log), mock: true };
	const apiKey = deps.apiKey?.trim();
	if (!apiKey) return null;
	const createLive =
		deps.createLiveProvider ??
		((key, name) => createOpenAiSpeechProvider({ apiKey: key, model: name }));
	return { provider: createLive(apiKey, model), mock: false };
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

async function handleStatus(
	request: Request,
	deps: SpeechPolicyDeps,
	model: string
): Promise<Response> {
	const actorId = await resolveBrowserActor(request, deps);
	const resolved = resolveProvider(deps, model);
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
		dailyLimitSeconds: limit,
		usedSeconds,
		remainingSeconds: Math.max(0, limit - usedSeconds),
		maxClipSeconds: MAX_CLIP_SECONDS,
		model
	});
}

async function transcribeWithQuota(
	context: {
		db: D1Database;
		actorId: string;
		limit: number;
		now: number;
		provider: SpeechTranscriptionProvider;
		mock: boolean;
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
		const result = await context.provider.transcribe(input);
		return json({
			text: result.text,
			durationSeconds: input.durationSeconds,
			usedSeconds: quota.usedSeconds,
			remainingSeconds: Math.max(0, context.limit - quota.usedSeconds),
			dailyLimitSeconds: context.limit,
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
		return json({ error: 'provider-unavailable', mock: context.mock }, 503);
	}
}

async function handleTranscribe(
	request: Request,
	deps: SpeechPolicyDeps,
	model: string
): Promise<Response> {
	if (!deps.origin || request.headers.get('origin') !== deps.origin)
		return json({ error: 'origin-denied' }, 403);
	const actorId = await resolveBrowserActor(request, deps);
	if (!actorId) return json({ error: 'session-required' }, 401);
	const resolved = resolveProvider(deps, model);
	if (!deps.db || !resolved) return json({ error: 'speech-unavailable' }, 503);
	const input = await parseTranscribeInput(request);
	if (!input) return json({ error: 'invalid-input' }, 400);
	return await transcribeWithQuota(
		{
			db: deps.db,
			actorId,
			limit: dailyLimit(deps.dailyLimitSeconds),
			now: deps.now,
			provider: resolved.provider,
			mock: resolved.mock
		},
		input
	);
}

export async function serveSpeech(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (deps.mock && deps.environment === 'production')
		return json({ error: 'speech-mock-forbidden' }, 500);
	const model = deps.model?.trim() || DEFAULT_SPEECH_MODEL;
	if (request.method === 'GET') return await handleStatus(request, deps, model);
	if (request.method === 'POST') return await handleTranscribe(request, deps, model);
	return json({ error: 'not-found' }, 404);
}
