// @harness-uid u_uyj3daq7by
/** The tracker adapter resolves these fields independently of the build request. */
export interface BuildDesignDecision {
	item: string;
	decision: 'approved' | 'rejected' | 'pending';
	revision: string;
	canvas: string;
}

export type ResolveBuildDesignDecision = (
	item: string
) => BuildDesignDecision | null | Promise<BuildDesignDecision | null>;
