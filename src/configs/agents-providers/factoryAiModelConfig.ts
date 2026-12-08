// @harness-uid u_nwkfixkdue
/**
 * Live model for every factory command AI step (design and plan; build will reuse it).
 * Mock runs keep this model name but call a fake model through the same caller.
 */
export const factoryAiModelConfig = {
	model: 'claude-sonnet-5-5',
	effort: 'high'
} as const;
