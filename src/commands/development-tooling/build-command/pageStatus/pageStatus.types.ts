// @harness-uid u_kw7hf3onif
import type { BuildPart } from '../buildTask.types';

export interface PartCounts {
	total: number;
	/** A tester pass of a part its build wrote. */
	pass: number;
	/** A judged coder turn that ended in the coder's failure. */
	fail: number;
	/** Taken as an existing component, with a pass or its file already there. */
	reused: number;
	/** Everything else: never started, or stopped by something that is no coder fault. */
	unbuilt: number;
}

/** What one receipt on origin says of one page. */
export interface PageReceipt {
	item: string;
	name: string;
	/** The plan run folder the build followed; absent before any part was planned. */
	plan?: string;
	parts: BuildPart[];
	/** Whether origin main holds the page this receipt passed. */
	merged: boolean;
}

/** What the checkout says of one page: its saved design and its published plan. */
export interface PageSource {
	name: string;
	designApproved: boolean;
	plan?: { folder: string; parts: string[] };
	/** Why the page's plan is not approved; absent for an approved one. */
	refusal?: string;
}

export interface PageRow {
	name: string;
	design: 'approved' | 'awaiting';
	plan: 'approved' | 'awaiting';
	state: 'assembled' | 'not assembled' | 'awaiting design' | 'awaiting plan';
	/** Why the page is not assembled or its plan not approved. */
	reason?: string;
	/** Counts against the current plan; absent for a page without one. */
	parts?: PartCounts;
	/** Receipts of this page that followed another plan run, which count for nothing. */
	olderPlanReceipts: number;
}

export interface SkippedBranch {
	branch: string;
	reason: string;
}

export interface PageStatus {
	origin: { branches: number; receipts: number; main: string | null };
	measure: {
		assembled: number;
		approved: number;
		awaitingDesign: number;
		awaitingPlan: number;
	};
	pages: PageRow[];
	skipped: SkippedBranch[];
}
