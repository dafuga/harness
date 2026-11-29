// @harness-uid u_hvqrt7mn6q
export interface ProviderPreferenceReader {
	/** The end of the Claude-only preference while it is on. */
	claudeOnlyUntil(): Promise<string | undefined>;
}

export interface TrackerProviderPreferenceAdapterConfig {
	/** Native Tracker configuration file; defaults to the one the tracker client selects. */
	path?: string;
	fetch?: (url: string, init: RequestInit) => Promise<Response>;
	timeoutMs?: number;
}
