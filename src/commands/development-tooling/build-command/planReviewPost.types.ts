// @harness-uid u_kw7hf3onif
import type { TrackerCall } from './buildTracker.types';
import type { PlanMarks } from './componentRegistry.types';
import type { PlanColourRoles, ReviewablePlan } from './planReviewTable.types';

/** A plan run as its review is posted: its table and the folder that holds its crops. */
export interface PostedPlan extends ReviewablePlan {
	folder: string;
}

export type PlanColourReader = (
	root: string,
	plan: PostedPlan,
	target?: string
) => Promise<PlanColourRoles>;

export interface PlanReviewOptions {
	call?: TrackerCall;
	/** An existing review tracker item to reuse rather than looking up by title. */
	item?: string;
	/** The marks the plan was given, shown in the Reuse column. */
	marks?: PlanMarks;
	/** Route file for resolving the app's theme tokens when reading new colour roles. */
	target?: string;
	/** Pre-read colour roles or custom reader; defaults to `planNewColourRoles`. */
	readColourRoles?: PlanColourReader;
}
