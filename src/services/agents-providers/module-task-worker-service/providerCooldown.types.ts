// @harness-uid u_b4uzqkb2i6
export type ProviderCooldowns = Partial<
	Record<'claude' | 'codex' | 'gemini', { until: string; recordedAt: string }>
>;
