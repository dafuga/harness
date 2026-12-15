// @harness-uid u_nga7qcb7su
export interface SpeechDictationStatus {
	available: boolean;
	mock?: boolean;
	provider?: string;
	languages?: readonly string[];
	dailyLimitSeconds?: number;
	usedSeconds?: number;
	remainingSeconds?: number;
	maxClipSeconds?: number;
	model?: string;
}

export interface SpeechDictationMeta {
	mock: boolean;
	provider?: string;
	usedSeconds: number;
	remainingSeconds: number;
	dailyLimitSeconds: number;
}

export interface SpeechDictationRecorder {
	start(handlers: {
		onData: (chunk: Blob) => void;
		onStop: () => void;
		onError: (cause: unknown) => void;
	}): void;
	stop(): void;
}

export interface SpeechDictationEvents {
	onRecording: () => void;
	onTranscribing: () => void;
	onTranscript: (text: string, meta: SpeechDictationMeta) => void;
	onDone: (error?: string) => void;
}

export type SpeechFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface SpeechDictationOptions {
	endpoint?: string;
	lang?: string;
	fixture?: string;
	fetchImpl?: SpeechFetch;
	createRecorder?: () => Promise<SpeechDictationRecorder | null>;
	now?: () => number;
}
