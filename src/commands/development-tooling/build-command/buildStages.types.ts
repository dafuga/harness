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
	concurrency?: number;
	kind?: BuildKind;
	hubBuild?: string;
	input?: string[];
	parts?: string[];
	inputs?: string;
	item?: string;
	canvas?: string;
	publish?: boolean;
	out?: string;
	fixture?: string;
	flow?: string;
	manifest?: string;
	sharedOnly?: boolean;
	model?: string;
	maxModel?: string;
	target?: string;
	mode?: string;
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
	budget?: string;
	benchmarkHistory?: string;
	budgetUsd?: string;
	designMatchTarget?: string;
	designMatchMaxRounds?: string;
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
