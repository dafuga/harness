// @harness-uid u_i7l3hcpha7
import type {
	BrowserSpeechHost,
	FallbackRecorder,
	PaidSpeechEvents,
	PaidSpeechOptions,
	PaidSpeechStatus
} from './speechFallback.types';

const SPEECH_ENDPOINT = '/api/speech';

export function canUseBrowserSpeech(
	host: BrowserSpeechHost = globalThis as BrowserSpeechHost
): boolean {
	return Boolean(host.SpeechRecognition || host.webkitSpeechRecognition);
}

export async function fetchSpeechStatus(
	fetchImpl: typeof fetch = fetch
): Promise<PaidSpeechStatus> {
	const response = await fetchImpl(SPEECH_ENDPOINT, { method: 'GET', credentials: 'same-origin' });
	if (!response.ok) return { available: false };
	return (await response.json()) as PaidSpeechStatus;
}

async function createBrowserRecorder(): Promise<FallbackRecorder> {
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	const recorder = new MediaRecorder(stream);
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

function errorCopy(code: string | undefined): string {
	if (code === 'shared-limit-reached')
		return 'Shared daily dictation limit reached. Try again tomorrow. No charge was made.';
	if (code === 'daily-cap-reached')
		return 'Daily 5-minute dictation limit reached. Try again tomorrow.';
	if (code === 'no-speech') return 'No speech detected. Try again.';
	if (code === 'provider-rate-limited') return 'Dictation is temporarily busy. Try again shortly.';
	return 'Paid dictation is unavailable right now. You can keep typing.';
}

function recorderErrorCopy(cause: unknown): string {
	const name = cause instanceof Error ? cause.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError')
		return 'Allow microphone access to use dictation.';
	if (name === 'NotFoundError') return 'The microphone is unavailable.';
	return 'Could not start dictation. You can keep typing.';
}

function buildAudioForm(
	chunks: Blob[],
	durationSeconds: number,
	options: PaidSpeechOptions
): FormData {
	const type = chunks[0]?.type || 'audio/webm';
	const blob = new Blob(chunks, { type });
	const form = new FormData();
	form.set('audio', new File([blob], 'dictation.webm', { type }));
	form.set('durationSeconds', String(Math.max(1, durationSeconds)));
	if (options.lang) form.set('lang', options.lang);
	if (options.fixture) form.set('fixture', options.fixture);
	return form;
}

function parseResultMeta(body: Record<string, unknown>) {
	return {
		mock: Boolean(body.mock),
		usedSeconds: Number(body.usedSeconds ?? 0),
		remainingSeconds: Number(body.remainingSeconds ?? 0),
		dailyLimitSeconds: Number(body.dailyLimitSeconds ?? 300)
	};
}

async function uploadClip(
	chunks: Blob[],
	durationSeconds: number,
	options: PaidSpeechOptions,
	events: PaidSpeechEvents
): Promise<void> {
	const fetchImpl = options.fetchImpl ?? fetch;
	const response = await fetchImpl(SPEECH_ENDPOINT, {
		method: 'POST',
		credentials: 'same-origin',
		body: buildAudioForm(chunks, durationSeconds, options)
	});
	const body = (await response.json()) as Record<string, unknown>;
	if (!response.ok) {
		events.ended(errorCopy(typeof body.error === 'string' ? body.error : undefined));
		return;
	}
	events.result(String(body.text ?? ''), parseResultMeta(body));
	events.ended();
}

export function startPaidSpeechFallback(
	events: PaidSpeechEvents,
	options: PaidSpeechOptions = {}
): () => void {
	const fetchImpl = options.fetchImpl ?? fetch;
	const createRecorder = options.createRecorder ?? createBrowserRecorder;
	const now = options.now ?? Date.now;
	let recorder: FallbackRecorder | null = null;
	let cancelled = false;
	let startedAt = 0;
	const chunks: Blob[] = [];

	void (async () => {
		const status = await fetchSpeechStatus(fetchImpl);
		if (cancelled) return;
		if (!status.available) {
			events.ended('Paid dictation is unavailable in this browser.');
			return;
		}
		if (status.sharedLimitReached) {
			events.ended(errorCopy('shared-limit-reached'));
			return;
		}
		if ((status.remainingSeconds ?? 0) <= 0) {
			events.ended(errorCopy('daily-cap-reached'));
			return;
		}
		recorder = await createRecorder();
		if (cancelled) {
			recorder.stop();
			return;
		}
		startedAt = now();
		recorder.start({
			onData: (chunk) => chunks.push(chunk),
			onStop: () => {
				const seconds = Math.max(1, Math.ceil((now() - startedAt) / 1000));
				void uploadClip(chunks, seconds, options, events).catch(() =>
					events.ended(errorCopy(undefined))
				);
			},
			onError: () => events.ended(errorCopy(undefined))
		});
		events.started();
	})().catch((cause) => {
		if (!cancelled) events.ended(recorderErrorCopy(cause));
	});

	return () => {
		if (recorder) recorder.stop();
		else cancelled = true;
	};
}
