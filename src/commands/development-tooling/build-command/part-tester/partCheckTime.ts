// @harness-uid u_kw7hf3onif
import type { BuildPartKind } from '../buildPartKind.types';
import type { EyeReviewTime } from './partEyeReview.types';

/**
 * Pure: how long one paid review of a part may run once this computer has started its call, and
 * how long that call may wait to be started. A small part's review answers in 43 to 56 s and
 * has 150 s. The page's is of the whole artboard: in build 9 of HubWorkDialog it was 32,300
 * tokens into its thought, at its usual 215 a second, when 150 s cut it (#1444). It has the
 * 300 s a review run by hand has.
 */
export function eyeReviewTime(kind: BuildPartKind): EyeReviewTime {
	return { timeoutMs: kind === 'page' ? 300_000 : 150_000, waitMs: 100_000 };
}

/**
 * Pure: the time the check of a built part has, its own test and the shared tester together. A
 * review's wait and run fit in it beside the tester's own work: 250 s of 300 s, and for the page
 * 400 s of 600 s, which is the most the task queue takes for a check.
 */
export const partCheckMs = (kind: BuildPartKind) => (kind === 'page' ? 600_000 : 300_000);
