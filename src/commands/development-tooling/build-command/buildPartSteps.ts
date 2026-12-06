// @harness-uid u_kw7hf3onif
import { turnsLeft } from './buildRetry';
import type { BuildPart } from './buildTask.types';

/** Red stub: the ladder's step count is still the two judged turns. */
export const stepsLeft = (part: Pick<BuildPart, 'stages'>) => turnsLeft(part);
