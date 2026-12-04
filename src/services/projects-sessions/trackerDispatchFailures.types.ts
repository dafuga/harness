// @harness-uid u_4rnjtzp6cn
export interface TrackerDispatchAttempt {
	id: string;
	token: string;
	waits: Map<string, { token: string; reason: string }>;
	signal: AbortSignal;
}
