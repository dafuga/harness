// @harness-uid u_lmmapg7p6n
import type {
	DictationEvent,
	DictationSession,
	SpeechResults,
	SpeechWindow
} from './dictation.types';

class DictationUnavailableError extends Error {}

function transcript(results: SpeechResults) {
	return Array.from(results, (result) => result[0].transcript.trim())
		.filter(Boolean)
		.join(' ');
}

const errors: Record<string, string> = {
	'not-allowed': 'Allow microphone access to dictate.',
	'service-not-allowed': 'Speech recognition is blocked in this browser.',
	'audio-capture': 'No microphone is available.',
	'language-not-supported': 'Dictation is unavailable in this language.',
	'no-speech': 'No speech detected. Try again.',
	network: 'The browser speech service is unavailable.'
};

export function startDictation(
	language: string,
	emit: (event: DictationEvent) => void
): DictationSession {
	const host: SpeechWindow = window;
	if (host.harnessDictation) return host.harnessDictation.start(language, emit);
	const Recognition = host.SpeechRecognition ?? host.webkitSpeechRecognition;
	if (!Recognition)
		throw new DictationUnavailableError('Dictation is unavailable in this browser.');
	const recognition = new Recognition();
	recognition.lang = language;
	recognition.interimResults = true;
	recognition.continuous = true;
	recognition.onstart = () => emit({ kind: 'listening' });
	recognition.onresult = ({ results }) => emit({ kind: 'text', text: transcript(results) });
	recognition.onerror = ({ error }) => {
		emit({ kind: 'error', message: errors[error] ?? 'Dictation stopped. Try again.' });
	};
	recognition.onend = () => emit({ kind: 'end' });
	recognition.start();
	return {
		stop: () => recognition.stop(),
		cancel() {
			recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
			recognition.abort();
		}
	};
}
