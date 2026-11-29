// @harness-uid u_4rnjtzp6cn
export interface TrackerDispatchAttempt {
	id: string;
	token: string;
	waits: Map<string, { token: string; reason: string }>;
	signal: AbortSignal;
}

export interface TrackerDispatchWorker {
	enabled: boolean;
	completed(): number;
	tick(signal: AbortSignal): Promise<void>;
	onError(error: unknown): void;
	restarting(): void;
	recoveryFailed(): void;
}
