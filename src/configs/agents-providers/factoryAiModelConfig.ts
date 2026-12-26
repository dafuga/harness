// @harness-uid u_nwkfixkdue
import { DEFAULT_AI_MODEL_LADDER } from '../../../packages/factory-runtime/src';

// Use the same first rung for single-model commands and factories.
export const factoryAiModelLadder = DEFAULT_AI_MODEL_LADDER;
export const factoryAiModelConfig = factoryAiModelLadder[0]!;
