// @harness-uid u_kw7hf3onif
import type { TrackerCall } from './buildTracker.types';
import type { PlanMarks } from './componentRegistry.types';
import type { ReviewablePlan } from './planReviewTable.types';

/** A plan run as its review is posted: its table and the folder that holds its crops. */
export interface PostedPlan extends ReviewablePlan {
	folder: string;
}

export interface PlanReviewOptions {
	call?: TrackerCall;
	/** The marks the plan was given, shown in the Reuse column. */
	marks?: PlanMarks;
}
