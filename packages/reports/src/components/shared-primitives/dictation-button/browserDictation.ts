// @harness-uid u_h267pdguqx
import type {
	DictationEvents,
	DictationStop,
	RecognitionConstructor,
	RecognitionOptions,
	RecognitionResultEvent,
	SpeechWindow
} from './dictation.types';

async function prepare(engine: RecognitionConstructor, options: RecognitionOptions) {
	const availability = await engine.available?.(options);
	if (availability === 'available') return true;
	if (availability === 'downloadable' || availability === 'downloading')
		return Boolean(await engine.install?.(options));
	return false;
}

function errorMessage(event: Event): string {
	const code = (event as Event & { error?: string }).error;
	if (code === 'not-allowed' || code === 'service-not-allowed')
		return 'Allow microphone access to use dictation.';
	if (code === 'audio-capture') return 'The microphone is unavailable.';
	if (code === 'no-speech') return 'No speech detected. Try again.';
	return 'Dictation ended. You can keep typing.';
}

export function browserDictation(events: DictationEvents): DictationStop {
	const host = window as SpeechWindow;
	const engine = host.SpeechRecognition ?? host.webkitSpeechRecognition;
	const unavailable = 'On-device dictation is unavailable in this browser or language.';
	if (!engine) {
		events.ended(unavailable);
		return () => {};
	}

	const recognition = new engine();
	const lang = navigator.language;
	const listeners = new AbortController();
	const { signal } = listeners;
	let started = false;
	recognition.lang = lang;
	recognition.continuous = true;
	recognition.interimResults = true;
	recognition.addEventListener('start', events.started, { signal });
	recognition.addEventListener('result', (event) => events.result(readTranscript(event)), {
		signal
	});
	recognition.addEventListener('error', (event) => events.ended(errorMessage(event)), { signal });
	recognition.addEventListener(
		'end',
		() => {
			started = false;
			events.ended();
		},
		{ signal }
	);
	void (async () => {
		if (
			!('processLocally' in recognition) ||
			!(await prepare(engine, { langs: [lang], processLocally: true }))
		) {
			if (!signal.aborted) events.ended(unavailable);
			return;
		}
		if (signal.aborted) return;
		recognition.processLocally = true;
		started = true;
		recognition.start();
	})().catch(() => {
		if (!signal.aborted) events.ended('Could not start dictation. You can keep typing.');
	});

	return () => {
		listeners.abort();
		if (started) recognition.abort();
	};
}

function readTranscript(event: Event): string {
	const { results } = event as RecognitionResultEvent;
	return Array.from(results, (result) => result[0]?.transcript ?? '')
		.join('')
		.trim();
}
