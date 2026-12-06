// @harness-uid u_lassdgthwf
export type WritingField = HTMLInputElement | HTMLTextAreaElement;
export type DictationStop = () => void;

export interface DictationEvents {
	started(): void;
	result(transcript: string): void;
	ended(message?: string): void;
}

export interface Recognition extends EventTarget {
	processLocally?: boolean;
	interimResults: boolean;
	continuous: boolean;
	lang: string;
	start(): void;
	abort(): void;
}

export interface RecognitionOptions {
	langs: string[];
	processLocally: boolean;
}

export interface RecognitionConstructor {
	new (): Recognition;
	available?(
		options: RecognitionOptions
	): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
	install?(options: RecognitionOptions): Promise<boolean>;
}

export interface RecognitionResultEvent extends Event {
	results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

export interface SpeechWindow extends Window {
	SpeechRecognition?: RecognitionConstructor;
	webkitSpeechRecognition?: RecognitionConstructor;
}

export interface NativeSpeechWindow extends Window {
	harnessDictation?: {
		start(lang: string, update: (payload: unknown) => void): () => void;
	};
	Capacitor?: {
		isNativePlatform?(): boolean;
		nativeCallback(
			plugin: string,
			method: string,
			options: { lang: string },
			update: (payload: unknown, error?: unknown) => void
		): Promise<string>;
		nativePromise(plugin: string, method: string, options: object): Promise<unknown>;
	};
}
