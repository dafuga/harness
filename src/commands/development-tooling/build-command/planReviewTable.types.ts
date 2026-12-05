// @harness-uid u_kw7hf3onif
/** A plan part as its review table reads it: its name, its crop and the parts that use it. */
export interface ReviewPart {
	name: string;
	image?: string | null;
	usedBy: string[];
}

/** A plan as its review table reads it: the page's sections, shared parts and layout parts. */
export interface ReviewablePlan {
	name: string;
	main: ReviewPart[];
	shared: ReviewPart[];
	layout?: ReviewPart[];
}

/** The review's markdown and the crop files its Image column names, in table order. */
export interface PlanReviewTable {
	markdown: string;
	images: string[];
}
