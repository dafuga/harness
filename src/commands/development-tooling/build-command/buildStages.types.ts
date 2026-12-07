// @harness-uid u_kw7hf3onif
export type BuildKind = 'component' | 'page' | 'feature';
export type BuildStage =
	| 'inventory'
	| 'design'
	| 'review'
	| 'contracts'
	| 'check-data'
	| 'code'
	| 'tester'
	| 'e2e'
	| 'video';

export interface BuildOptions {
	goal?: string;
	from?: string;
	designTier?: 'variant' | 'page' | 'core';
	mock?: boolean;
	dryRun?: boolean;
	plan?: boolean;
	design?: boolean;
	json?: boolean;
	verbose?: boolean;
	video?: boolean;
	budgetUsd?: string;
	/** Pictures a page design is drawn from. */
	reference?: string[];
	/** Draw an approved page design again. */
	redraw?: boolean;
	/** Review comments fed back into design or plan rework. */
	feedback?: string;
	/** Wait for a pinned Approve answer and start the next command automatically. */
	follow?: boolean;
	model?: string;
	intelligence?: string;
	target?: string;
	concurrency?: string;
	reserveUsd?: string;
	parts?: string;
	/** Mark the newest published plan against the shared-component list without planning again. */
	sharedOnly?: boolean;
	/** Re-render only the shared layout shell around existing page artboards without redrawing content. */
	shellOnly?: boolean;
	/** False when `--no-publish` skips remote branch push and tracker review/artifact writes. */
	publish?: boolean;
	/** Recorded plan run folder whose model replies a mock plan replays. */
	replies?: string;
	eyeModel?: string;
}

export interface BuildRequest {
	kind: BuildKind;
	name: string;
	goal: string;
	item: string;
	budgetUsd: number;
	designTier?: BuildOptions['designTier'];
	stages: BuildStage[];
}

export interface BuildObservation {
	stage: BuildStage;
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	minutes: number;
	costUsd: number;
}

export interface MockReceipt extends BuildRequest {
	mode: 'MOCK';
	status: 'running' | 'review' | 'blocked' | 'complete' | 'cancelled';
	observations: BuildObservation[];
}

export interface BuildStageAdapter {
	run(stage: BuildStage, request: BuildRequest): BuildObservation;
}
