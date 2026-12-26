// @harness-uid u_i7l3hcpha7
export interface PaidSpeechStatus {
	available: boolean;
	mock?: boolean;
	dailyLimitSeconds?: number;
	usedSeconds?: number;
	remainingSeconds?: number;
	sharedLimitReached?: boolean;
	maxClipSeconds?: number;
	model?: string;
}

export interface PaidSpeechResultMeta {
	mock: boolean;
	usedSeconds: number;
	remainingSeconds: number;
	dailyLimitSeconds: number;
}

export interface PaidSpeechEvents {
	started(): void;
	result(transcript: string, meta: PaidSpeechResultMeta): void;
	ended(message?: string): void;
}

export interface FallbackRecorderHandlers {
	onData(chunk: Blob): void;
	onStop(): void;
	onError(error: unknown): void;
}

export interface FallbackRecorder {
	start(handlers: FallbackRecorderHandlers): void;
	stop(): void;
}

export interface PaidSpeechOptions {
	lang?: string;
	fixture?: string;
	fetchImpl?: typeof fetch;
	createRecorder?: () => Promise<FallbackRecorder>;
	now?: () => number;
}

export interface BrowserSpeechHost {
	SpeechRecognition?: unknown;
	webkitSpeechRecognition?: unknown;
}
