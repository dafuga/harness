// @harness-uid u_kw7hf3onif
import { elementBoxes, rectUnion } from './designCropCandidates';
import type { Elements } from './designCropCandidates.types';

/**
 * Pure: the one box around the chosen elements of the design inventory. The measuring module is
 * the plan's own, taken unchanged; this keeps the callers that ask for a single union.
 */
export const elementUnion = (elements: Elements, ids: string[]) =>
	rectUnion(elementBoxes(elements, ids));
