// @harness-uid u_kw7hf3onif
import type { DesignTrackerCall } from './designReviewPost.types';

export interface ApprovedDesignNext {
	kind: 'design';
	item: string;
	page: string;
	commit: string;
	canvas: string;
	nextCommand: readonly ['plan', 'page', string];
}

export interface ApprovedPlanNext {
	kind: 'plan';
	item: string;
	page: string;
	commit: string;
	folder: string;
	nextCommand: readonly ['build', 'page', string];
}

export type ApprovedReviewNext = ApprovedDesignNext | ApprovedPlanNext;

export interface PlanStartContext {
	item: string;
	commit: string;
	canvas: string;
	manifest: string;
}

export interface BuildStartContext {
	item: string;
	commit: string;
	folder: string;
}

export interface AdvanceReviewOptions {
	call?: DesignTrackerCall;
	page?: string;
	expectedCommit?: string;
	mock?: boolean;
	target?: string;
	runPlan?: (page: string, context: PlanStartContext) => Promise<unknown>;
	runBuild?: (page: string, context: BuildStartContext) => Promise<unknown>;
}

export interface AdvanceReviewResult {
	status: 'started';
	kind: 'design' | 'plan';
	item: string;
	page: string;
	approvedCommit: string;
	nextCommand: readonly string[];
	result: unknown;
}

export interface ReviewWaitAsk {
	kind: 'design' | 'plan';
	item: string;
	page: string;
	commit: string;
	question: string;
}

export interface FollowPlanReceipt {
	folder?: string;
	imageFolder?: string;
	commit?: string;
	review?: { item: string; question: string } | string;
}

export interface FollowReviewOptions {
	call?: DesignTrackerCall;
	mock?: boolean;
	target?: string;
	pollMs?: number;
	maxPolls?: number;
	runDesign?: () => Promise<{
		status: string;
		review?: { item: string; question: string; design: string };
	}>;
	runPlan?: (page: string, context: PlanStartContext) => Promise<unknown>;
	runBuild?: (page: string, context: BuildStartContext) => Promise<unknown>;
	waitForAnswer?: (ask: ReviewWaitAsk) => Promise<void>;
}

export interface FollowReviewOutcome {
	status: 'complete' | 'not-approved' | 'blocked';
	page: string;
	stage?: 'design' | 'plan';
	reason?: string;
	design: { item?: string; commit?: string; result: unknown };
	plan?: { item?: string; commit?: string; result: unknown };
	build?: { commit?: string; result: unknown };
}

export interface VerifyReviewContext {
	root: string;
	itemId: string;
	page: string;
	readItem: (id: string) => Promise<unknown>;
	expectedCommit?: string;
}

export type DesignToPlanStep =
	| { stop: FollowReviewOutcome }
	| {
			design: { item: string; commit: string; result: unknown };
			planned: AdvanceReviewResult;
	  };
