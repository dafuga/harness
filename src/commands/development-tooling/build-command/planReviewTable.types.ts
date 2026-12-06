import type { SizeVariant, StyleVariant } from './settleSharedParts.types';

// @harness-uid u_kw7hf3onif
/** A plan part as its review table reads it: its name, its crop and the parts that use it. */
export interface ReviewPart {
	name: string;
	image?: string | null;
	usedBy: string[];
	sizeVariants?: SizeVariant[];
	styleVariants?: StyleVariant[];
}

/** A plan as its review table reads it: the page's sections, shared parts and layout parts. */
export interface ReviewablePlan {
	name: string;
	main: ReviewPart[];
	shared: ReviewPart[];
	layout?: ReviewPart[];
}

/** One colour the plan's design draws that no theme token of the app names yet. */
export interface PlanColourRole {
	use: string;
	colour: string;
	design?: string;
	nearest?: { token: string; colour: string };
	parts: string[];
}

/** New colour roles read for a plan review, or why they could not be read. */
export type PlanColourRoles = { roles: PlanColourRole[] } | { error: string };

/** The review's markdown and the crop files its Image column names, in table order. */
export interface PlanReviewTable {
	markdown: string;
	images: string[];
}
