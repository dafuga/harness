// @harness-uid u_nwkfixkdue
import { DEFAULT_AI_MODEL_LADDER } from '../../../packages/factory-runtime/src';

/**
 * Live model for every factory command AI step (design and plan; build will reuse it).
 * Mock runs keep this model name but call a fake model through the same caller.
 */
export const factoryAiModelConfig = {
	model: 'claude-sonnet-5-5',
	effort: 'high'
} as const;

/** Default ordered model ladder for AI factory steps: Ember -> Haiku max -> Sonnet medium. */
export const factoryAiModelLadder = DEFAULT_AI_MODEL_LADDER;
