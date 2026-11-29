// @harness-uid u_hvqrt7mn6q
export type ActiveProviderPreference = {
	provider: 'claude' | 'codex';
	/** Null means Codex-only is active until cleared. */
	until: string | null;
};

export interface ProviderPreferenceReader {
	active(): Promise<ActiveProviderPreference | undefined>;
}

export interface TrackerProviderPreferenceAdapterConfig {
	/** Native Tracker configuration file; defaults to the one the tracker client selects. */
	path?: string;
	fetch?: (url: string, init: RequestInit) => Promise<Response>;
	timeoutMs?: number;
}
