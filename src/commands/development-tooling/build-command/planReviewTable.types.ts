// @harness-uid u_kw7hf3onif
import type { SizeVariant, StyleVariant } from './settleSharedParts.types';

/** Which section of the plan a part belongs to, in display order: page -> shared -> layout. */
export type PlanPartGroup = 'page part' | 'shared' | 'layout';

/** What the plan does with a part: reuse existing/planned, adapt an existing unit, or build NEW. */
export type PlanPartAction = 'reuse' | 'adapt' | 'NEW';

/** A plan part as its review table reads it: its name, its crop and the parts that use it. */
export interface ReviewPart {
	name: string;
	image?: string | null;
	usedBy: string[];
	decision?: string;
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

/** One resolved part row shared by `parts-sheet.png` and `plan-review.md`. */
export interface PlanReviewEntry {
	part: ReviewPart;
	group: PlanPartGroup;
	action: PlanPartAction;
	reuseLabel: string;
	image?: string;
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

/** The review's markdown and the image files it names, with `parts-sheet.png` first. */
export interface PlanReviewTable {
	markdown: string;
	images: string[];
}
