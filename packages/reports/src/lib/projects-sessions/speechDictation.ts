// @harness-uid u_nga7qcb7su
import type {
	SpeechDictationEvents,
	SpeechDictationMeta,
	SpeechDictationOptions,
	SpeechDictationRecorder,
	SpeechDictationStatus
} from './speechDictation.types';

const DEFAULT_ENDPOINT = '/api/speech';
const PREFERRED_MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];

/** Joins dictated text onto an existing draft with a single space, never auto-sending. */
export function appendDictationText(existing: string, spoken: string): string {
	const clean = spoken.trim();
	if (!clean) return existing;
	if (!existing.trim()) return clean;
	return /\s$/.test(existing) ? `${existing}${clean}` : `${existing} ${clean}`;
}

export async function fetchDictationStatus(
	options: Pick<SpeechDictationOptions, 'endpoint' | 'fetchImpl'> = {}
): Promise<SpeechDictationStatus> {
	const fetchImpl = options.fetchImpl ?? fetch;
	const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
	try {
		const response = await fetchImpl(endpoint, { method: 'GET', credentials: 'same-origin' });
		if (!response.ok) return { available: false };
		return (await response.json()) as SpeechDictationStatus;
	} catch {
		return { available: false };
	}
}

function preferredMimeType(): string | undefined {
	if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function')
		return undefined;
	return PREFERRED_MIMES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

async function createBrowserRecorder(): Promise<SpeechDictationRecorder | null> {
	if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
		return null;
	}
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	const mimeType = preferredMimeType();
	const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
	const release = () => stream.getTracks().forEach((track) => track.stop());
	return {
		start(handlers) {
			recorder.ondataavailable = (event) => {
				if (event.data.size > 0) handlers.onData(event.data);
			};
			recorder.onstop = () => {
				release();
				handlers.onStop();
			};
			recorder.onerror = (event) => {
				release();
				handlers.onError(event);
			};
			recorder.start();
		},
		stop() {
			if (recorder.state !== 'inactive') recorder.stop();
			else release();
		}
	};
}

function mapErrorCode(code: string | undefined): string {
	if (code === 'daily-cap-reached')
		return 'Daily 5-minute dictation limit reached. Try again tomorrow.';
	if (code === 'no-speech') return 'No speech detected. Try again.';
	if (code === 'provider-rate-limited') return 'Dictation is temporarily busy. Try again shortly.';
	if (code === 'provider-timeout') return 'Dictation timed out. Try again.';
	return 'Dictation is unavailable right now. You can keep typing.';
}

function mapRecorderError(cause: unknown): string {
	const name = cause instanceof Error ? cause.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError')
		return 'Allow microphone access to dictate.';
	if (name === 'NotFoundError') return 'No microphone was found.';
	return 'Could not start dictation. You can keep typing.';
}

function extensionForMime(type: string): string {
	if (type === 'audio/mp4') return 'm4a';
	if (type === 'audio/ogg') return 'ogg';
	return 'webm';
}

function buildForm(
	chunks: Blob[],
	durationSeconds: number,
	options: SpeechDictationOptions
): FormData {
	const rawType = chunks[0]?.type || 'audio/webm';
	const type = rawType.split(';')[0] || 'audio/webm';
	const ext = extensionForMime(type);
	const blob = new Blob(chunks, { type });
	const form = new FormData();
	form.set('audio', new File([blob], `dictation.${ext}`, { type }));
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
	options: SpeechDictationOptions,
	events: SpeechDictationEvents
): Promise<void> {
	const fetchImpl = options.fetchImpl ?? fetch;
	const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
	events.onTranscribing();
	const response = await fetchImpl(endpoint, {
		method: 'POST',
		credentials: 'same-origin',
		body: buildForm(chunks, durationSeconds, options)
	});
	const body = (await response.json()) as Record<string, unknown>;
	if (!response.ok) {
		events.onDone(mapErrorCode(typeof body.error === 'string' ? body.error : undefined));
		return;
	}
	events.onTranscript(String(body.text ?? ''), parseMeta(body));
	events.onDone();
}

/** Records audio via MediaRecorder and transcribes through Harness /api/speech (never OS dictation). */
export function startSpeechDictation(
	events: SpeechDictationEvents,
	options: SpeechDictationOptions = {}
): () => void {
	const createRecorder = options.createRecorder ?? createBrowserRecorder;
	const now = options.now ?? Date.now;
	let recorder: SpeechDictationRecorder | null = null;
	let cancelled = false;
	let startedAt = 0;
	const chunks: Blob[] = [];

	void (async () => {
		const status = await fetchDictationStatus(options);
		if (cancelled) return;
		if (!status.available) {
			events.onDone('Dictation is unavailable right now. You can keep typing.');
			return;
		}
		if ((status.remainingSeconds ?? 0) <= 0) {
			events.onDone(mapErrorCode('daily-cap-reached'));
			return;
		}
		recorder = await createRecorder();
		if (!recorder) {
			events.onDone('Speech recording is unavailable in this browser.');
			return;
		}
		if (cancelled) {
			recorder.stop();
			return;
		}
		startedAt = now();
		recorder.start({
			onData: (chunk) => chunks.push(chunk),
			onStop: () => {
				const seconds = Math.max(1, Math.ceil((now() - startedAt) / 1000));
				void uploadRecording(chunks, seconds, options, events).catch(() =>
					events.onDone(mapErrorCode(undefined))
				);
			},
			onError: () => events.onDone(mapErrorCode(undefined))
		});
		events.onRecording();
	})().catch((cause) => {
		if (!cancelled) events.onDone(mapRecorderError(cause));
	});

	return () => {
		if (recorder) recorder.stop();
		else cancelled = true;
	};
}
