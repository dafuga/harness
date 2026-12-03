// @harness-uid u_kw7hf3onif
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** The fixed ids of the review checklist. */
export type ReviewItemId =
	| 'no-banner'
	| 'no-placeholder'
	| 'no-fixture-content'
	| 'no-clipping'
	| 'no-overlap'
	| 'no-empty-region'
	| 'list-cards-compact'
	| 'options-grid'
	| 'real-links'
	| 'navigation-present'
	| 'matches-desktop';

/** One rule a reviewing model answers for the picture of a drawn artboard. */
export interface ReviewItem {
	id: ReviewItemId;
	rule: string;
}

/** A drawn artboard as its measured checks rendered it: its picture and the text it shows. */
export interface RenderedShot {
	picture: Buffer;
	text: string;
}

/** What every review of one run shares: the screen, and what its drawings are held against. */
export interface ReviewSubject {
	/** The screen as the drawing prompts name it, such as "the page HubTasksPage". */
	target: string;
	/** The desktop style or reference picture, when the run has one: it shows the app navigation. */
	style?: Buffer;
	/** A dialog, drawer or sheet over a page: the app navigation is not asked of it. */
	dialog?: boolean;
}

/** One drawing to review: its layout, the draw attempt that made it and the picture beside it. */
export interface ReviewAsked extends ReviewSubject, RenderedShot {
	layout: ReferenceLayout;
	/** The number of the draw attempt, within its layout, whose drawing is judged. */
	attempt: number;
	/** The picture of the accepted desktop drawing, which a phone drawing is compared with. */
	desktop?: Buffer;
}

/** One checklist item a reviewer failed, with what it pointed at. */
export interface ReviewFailure {
	id: ReviewItemId;
	reason: string;
}

/** One review call: which drawing it judged, what it cost and what it found. */
export interface DrawingReview {
	layout: ReferenceLayout;
	/** The draw attempt of that layout whose drawing was judged. */
	attempt: number;
	/** The call's number among the reviews of its layout. */
	review: number;
	model: string;
	effort: string;
	/** From the request to the end of the call, the wait for a resource reservation included. */
	minutes: number;
	/** The wait for a resource reservation before the model started; absent when it never did. */
	queuedMinutes?: number;
	/** Zero when the call stopped before the provider reported a cost. */
	costUsd: number;
	verdict: 'passed' | 'failed' | 'call failed' | 'not started';
	/** The failed checklist items; empty unless the verdict is failed. */
	failed: ReviewFailure[];
	/** Why the call failed or its answer could not be read. */
	reason?: string;
	usage?: unknown;
}

/** One review call to make: the drawing judged, the request and the items it must answer. */
export interface ReviewStep {
	layout: ReferenceLayout;
	attempt: number;
	prompt: string;
	images: Buffer[];
	ids: ReviewItemId[];
}
