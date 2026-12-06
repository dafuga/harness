// @harness-uid u_bl6xl2h4a3
export type TrackerPreferredProvider = 'claude' | 'gemini';

export type TrackerProviderPreference = {
	provider: TrackerPreferredProvider | null;
	until: string | null;
	set_at: number;
	/** When the preference now in force began; extending it keeps this. */
	since?: number;
};
