// @harness-uid u_bl6xl2h4a3
export interface CodexRateLimitReading {
	at: number;
	usedPercent: number;
	creditsBalance: string | null;
	resetsAt: string | null;
	source: 'api' | 'log';
}

export interface ReadCodexRateLimitsOptions {
	now: number;
	quotaDir?: string;
	logRoots?: readonly string[];
	signal?: AbortSignal;
}
