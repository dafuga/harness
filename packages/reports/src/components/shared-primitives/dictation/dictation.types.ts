// @harness-uid u_egllcdcg3p
export type DictationPhase = 'idle' | 'starting' | 'listening' | 'finishing';
export type SpeechField = HTMLInputElement | HTMLTextAreaElement;

export type DictationEvent =
	| { kind: 'listening'; message?: string }
	| { kind: 'text'; text: string }
	| { kind: 'error'; message: string }
	| { kind: 'end' };

export type DictationSession = { stop(): void; cancel(): void };
export type DictationStart = (
	language: string,
	emit: (event: DictationEvent) => void
) => DictationSession;

export type SpeechResult = { readonly [index: number]: { transcript: string } };
export type SpeechResults = { readonly length: number; readonly [index: number]: SpeechResult };

export type BrowserSpeech = {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	onstart: (() => void) | null;
	onresult: ((event: { results: SpeechResults }) => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
};

export type SpeechWindow = Window & {
	SpeechRecognition?: new () => BrowserSpeech;
	webkitSpeechRecognition?: new () => BrowserSpeech;
	harnessDictation?: { start: DictationStart };
};
