// @harness-uid u_nga7qcb7su
import type {
	SpeechDictationEvents,
	SpeechDictationMeta,
	SpeechDictationOptions,
	SpeechDictationRecorder,
	SpeechDictationSession,
	SpeechDictationSessionContext,
	SpeechDictationStatus
} from './speechDictation.types';

const DEFAULT_ENDPOINT = '/api/speech';
const PREFERRED_MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
const MIME_EXTENSIONS: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
const ERROR_MESSAGES: Record<string, string> = {
	'shared-limit-reached':
		'Shared daily dictation limit reached. Try again tomorrow. No charge was made.',
	'daily-cap-reached': 'Daily 5-minute dictation limit reached. Try again tomorrow.',
	'no-speech': 'No speech detected. Try again.',
	'provider-rate-limited': 'Dictation is temporarily busy. Try again shortly.',
	'provider-timeout': 'Dictation timed out. Try again.'
};
const FALLBACK_ERROR = 'Dictation is unavailable right now. You can keep typing.';

/** Joins dictated text onto an existing draft with a single space, never auto-sending. */
export function appendDictationText(existing: string, spoken: string): string {
	const clean = spoken.trim();
	if (!clean) return existing;
	if (!existing.trim()) return clean;
	return /\s$/.test(existing) ? `${existing}${clean}` : `${existing} ${clean}`;
}

export async function fetchDictationStatus(
	options: Pick<SpeechDictationOptions, 'endpoint' | 'fetchImpl'> = {},
	signal?: AbortSignal
): Promise<SpeechDictationStatus> {
	try {
		const res = await (options.fetchImpl ?? fetch)(options.endpoint ?? DEFAULT_ENDPOINT, {
			method: 'GET',
			credentials: 'same-origin',
			...(signal && { signal })
		});
		return res.ok ? ((await res.json()) as SpeechDictationStatus) : { available: false };
	} catch {
		return { available: false };
	}
}

async function createBrowserRecorder(): Promise<SpeechDictationRecorder | null> {
	if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null;
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	const release = () => stream.getTracks().forEach((track) => track.stop());
	const mimeType =
		typeof MediaRecorder.isTypeSupported === 'function'
			? PREFERRED_MIMES.find((mime) => MediaRecorder.isTypeSupported(mime))
			: undefined;
	let recorder: MediaRecorder;
	try {
		recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
	} catch (cause) {
		release();
		throw cause;
	}
	return {
		start(handlers) {
			recorder.ondataavailable = (e) => e.data.size > 0 && handlers.onData(e.data);
			recorder.onstop = () => (release(), handlers.onStop());
			recorder.onerror = (e) => (release(), handlers.onError(e));
			try {
				recorder.start();
			} catch (cause) {
				release();
				throw cause;
			}
		},
		stop: () => (recorder.state !== 'inactive' ? recorder.stop() : release())
	};
}

function mapRecorderError(cause: unknown): string {
	const name = cause instanceof Error ? cause.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError')
		return 'Allow microphone access to dictate.';
	return name === 'NotFoundError'
		? 'No microphone was found.'
		: 'Could not start dictation. You can keep typing.';
}

function buildForm(
	chunks: Blob[],
	durationSeconds: number,
	options: SpeechDictationOptions
): FormData {
	const type = (chunks[0]?.type || 'audio/webm').split(';')[0] || 'audio/webm';
	const ext = MIME_EXTENSIONS[type] ?? 'webm';
	const form = new FormData();
	form.set('audio', new File([new Blob(chunks, { type })], `dictation.${ext}`, { type }));
	form.set('durationSeconds', String(Math.max(1, durationSeconds)));
	if (options.lang) form.set('lang', options.lang);
	if (options.fixture) form.set('fixture', options.fixture);
	return form;
}

function parseMeta(body: Record<string, unknown>): SpeechDictationMeta {
	return {
		mock: Boolean(body.mock),
		provider: typeof body.provider === 'string' ? body.provider : undefined,
		usedSeconds: Number(body.usedSeconds ?? 0),
		remainingSeconds: Number(body.remainingSeconds ?? 0),
		dailyLimitSeconds: Number(body.dailyLimitSeconds ?? 300)
	};
}

async function uploadRecording(
	chunks: Blob[],
	durationSeconds: number,
	ctx: SpeechDictationSessionContext
): Promise<void> {
	if (ctx.isCancelled()) return;
	ctx.events.onTranscribing();
	const res = await (ctx.options.fetchImpl ?? fetch)(ctx.options.endpoint ?? DEFAULT_ENDPOINT, {
		method: 'POST',
		credentials: 'same-origin',
		body: buildForm(chunks, durationSeconds, ctx.options),
		signal: ctx.signal
	});
	if (ctx.isCancelled()) return;
	const body = (await res.json()) as Record<string, unknown>;
	if (ctx.isCancelled()) return;
	const err = typeof body.error === 'string' ? ERROR_MESSAGES[body.error] : undefined;
	if (!res.ok) return ctx.events.onDone(err || FALLBACK_ERROR);
	ctx.events.onTranscript(String(body.text ?? ''), parseMeta(body));
	ctx.events.onDone();
}

async function acquireRecorder(
	ctx: SpeechDictationSessionContext
): Promise<SpeechDictationRecorder | null> {
	const status = await fetchDictationStatus(ctx.options, ctx.signal);
	if (ctx.isCancelled()) return null;
	if (!status.available) return (ctx.events.onDone(FALLBACK_ERROR), null);
	if (status.sharedLimitReached)
		return (ctx.events.onDone(ERROR_MESSAGES['shared-limit-reached']), null);
	if ((status.remainingSeconds ?? 0) <= 0)
		return (ctx.events.onDone(ERROR_MESSAGES['daily-cap-reached']), null);
	const next = await (ctx.options.createRecorder ?? createBrowserRecorder)();
	if (ctx.isCancelled()) return (next?.stop(), null);
	return next ?? (ctx.events.onDone('Speech recording is unavailable in this browser.'), null);
}

function startRecorderSession(
	recorder: SpeechDictationRecorder,
	ctx: SpeechDictationSessionContext
): void {
	const now = ctx.options.now ?? Date.now;
	const chunks: Blob[] = [];
	const startedAt = now();
	try {
		recorder.start({
			onData: (chunk) => !ctx.isCancelled() && chunks.push(chunk),
			onStop: () => {
				if (ctx.isCancelled()) return;
				const secs = Math.max(1, Math.ceil((now() - startedAt) / 1000));
				void uploadRecording(chunks, secs, ctx).catch(
					() => !ctx.isCancelled() && ctx.events.onDone(FALLBACK_ERROR)
				);
			},
			onError: () => !ctx.isCancelled() && ctx.events.onDone(FALLBACK_ERROR)
		});
	} catch (cause) {
		try {
			recorder.stop();
		} catch {
			/* ignore */
		}
		throw cause;
	}
}

/** Records audio via MediaRecorder and transcribes through Harness /api/speech (never OS dictation). */
export function startSpeechDictation(
	events: SpeechDictationEvents,
	options: SpeechDictationOptions = {}
): SpeechDictationSession {
	const abortController = new AbortController();
	let recorder: SpeechDictationRecorder | null = null;
	let started = false;
	let stopped = false;
	let cancelled = false;
	const ctx: SpeechDictationSessionContext = {
		options,
		events,
		signal: abortController.signal,
		isCancelled: () => cancelled
	};
	const cancel = () => {
		if (cancelled) return;
		((cancelled = true), abortController.abort());
		if (recorder && !stopped) ((stopped = true), recorder.stop());
	};
	void acquireRecorder(ctx)
		.then((next) => {
			if (!next || cancelled) return;
			recorder = next;
			startRecorderSession(recorder, ctx);
			started = true;
			if (cancelled) cancel();
			else events.onRecording();
		})
		.catch((cause) => !cancelled && events.onDone(mapRecorderError(cause)));
	return {
		stop: () => {
			if (cancelled || stopped) return;
			if (!started || !recorder) return cancel();
			((stopped = true), recorder.stop());
		},
		cancel
	};
}
