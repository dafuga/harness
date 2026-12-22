import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { clipSeconds, SpeechServerFactory, MAX_CLIP_SECONDS } from './SpeechServerFactory';
export { DEFAULT_DAILY_LIMIT_SECONDS, MAX_CLIP_SECONDS } from './SpeechServerFactory';
import { SpeechProviderError } from './SpeechServerFactory.providerError';
import { DEFAULT_OPENAI_MODEL, resolveSpeechProvider } from './SpeechServerFactory.providers';
import type {
	ResolvedSpeechProvider,
	SpeechPolicyDeps,
	SpeechTranscribeInput,
	SpeechTranscribeResult
} from './SpeechServerFactory.types';
import { speechBudget } from './SpeechServerFactory.budget';
import { readDailyUsage } from './SpeechServerFactory.store';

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
const replies = respond({
	refusals: {
		origin: [403, 'origin-denied'],
		session: [401, 'session-required'],
		unbound: [503, 'speech-unavailable'],
		invalid: [400, 'invalid-input'],
		cap: [429, 'daily-cap-reached'],
		provider: [503, 'provider-unavailable'],
		mock: [500, 'speech-mock-forbidden'],
		route: [404, 'not-found']
	}
});
const { json, refuse } = replies;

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
	return SpeechServerFactory.authorize(session, deps.now, deps.dailyLimitSeconds, {
		ownerId: deps.ownerId,
		configuredLimit: deps.sharedDailyLimitSeconds
	});
}

const budgetFor = (db: D1Database, factory: SpeechServerFactory) =>
	speechBudget(db, factory.target(), factory.sharedLimit);

/** Own usage, with nothing left once the shared total is spent. */
async function visibleUsage(db: D1Database, factory: SpeechServerFactory, used: number) {
	const usage = factory.usage(used);
	const shared = await budgetFor(db, factory).sharedLeft();
	return { ...usage, remainingSeconds: Math.min(usage.remainingSeconds, shared) };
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
		...(await visibleUsage(deps.db, factory, usedSeconds)),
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
	const budget = budgetFor(db, factory);
	const used = await readDailyUsage({ db, ...factory.target() });
	const left = Math.min(factory.limit - used, await budget.sharedLeft());
	const available = Math.min(MAX_CLIP_SECONDS, left);
	const denied = async (total: number) => refuse('cap', await visibleUsage(db, factory, total));
	if (available < 1) return denied(used);
	const reservation = factory.reservation(resolved.mock ? input.durationSeconds : available);
	if (!reservation) return refuse('invalid');
	const quota = await budget.reserve(reservation);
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
		await budget.refund(reservation.seconds, reservation.now);
		if (cause instanceof SpeechProviderError)
			return json({ error: cause.code, mock: cause.mock }, cause.status);
		return refuse('provider', { mock: resolved.mock });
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
	const unavailable = () => refuse('provider', { mock: resolved.mock });
	const settlement = clipSeconds.settle(held, resolved.mock ? held : result.durationSeconds);
	if (settlement.kind === 'unknown-amount') return unavailable();
	if (settlement.kind === 'over-use') return refuse('invalid');
	if (settlement.kind === 'over-hold') return refuse('cap', factory.usage(used));
	const { spent: seconds, unused } = settlement;
	if (unused) await budgetFor(db, factory).refund(unused, factory.now);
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
	if (!deps.origin || request.headers.get('origin') !== deps.origin) return refuse('origin');
	const factory = await resolveFactory(request, deps);
	if (!factory) return refuse('session');
	const resolved = resolveSpeechProvider(deps);
	if (!deps.db || !resolved) return refuse('unbound');
	const input = await parseTranscribeInput(request);
	if (!input) return refuse('invalid');
	return await transcribeWithQuota(factory, deps.db, resolved, input);
}

export async function serveSpeech(request: Request, deps: SpeechPolicyDeps): Promise<Response> {
	if (deps.mock && deps.environment === 'production') return refuse('mock');
	if (request.method === 'GET') return await handleStatus(request, deps);
	if (request.method === 'POST') return await handleTranscribe(request, deps);
	return refuse('route');
}
