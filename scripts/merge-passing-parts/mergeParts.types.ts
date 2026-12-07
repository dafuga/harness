// @harness-uid u_bmltm5gmdz
// @harness-uid u_mp915merge
export type MergeMode = 'squash' | 'merge';

export type MergeGateName = 'pr' | 'receipt' | 'rebase' | 'focused-tests' | 'rules';

export interface PullRequestInfo {
	number: number;
	title: string;
	headRefName: string;
	headRefOid: string;
	baseRefName: string;
	labels: string[];
	state: string;
	isDraft?: boolean;
	isCrossRepository?: boolean;
}

export interface RebaseResult {
	ok: boolean;
	head?: string;
	base?: string;
	tree?: string;
	changedFiles?: string[];
	reason?: string;
}

export interface GateCheckResult {
	ok: boolean;
	output?: string;
	reason?: string;
}

export interface FailureItemInput {
	pr: PullRequestInfo;
	gate: MergeGateName;
	reason: string;
	target: string;
}

export interface ReceiptPartRow {
	name: string;
	component: string;
	target: string;
	test: string;
	reused: boolean;
	landed?: string;
	checkpoint?: string;
	computer?: string;
	handoff?: { doctor?: string };
	registry?: { state?: string };
	stages: Array<{ stage: string; result: 'pass' | 'fail'; computer?: string }>;
}

export interface ReceiptGateVerdict {
	ok: boolean;
	reason?: string;
	partTests: string[];
}

export interface RulesCheckInput {
	head: string;
	changedFiles: string[];
	partTests: string[];
}

export interface MergePartsDeps {
	readPr(pr: number): Promise<PullRequestInfo>;
	readJudgingHost(): Promise<string>;
	readReceipt(item: string, receiptRef?: string): Promise<object | null | undefined>;
	hasRegressionLoopNotes(pr: PullRequestInfo, target: string): Promise<boolean>;
	rebaseOntoTarget(pr: PullRequestInfo, target: string, dryRun?: boolean): Promise<RebaseResult>;
	runFocusedChecks(item: string, head: string): Promise<GateCheckResult>;
	runRulesCheck(input: RulesCheckInput): Promise<GateCheckResult>;
	mergePr(pr: number, mode: MergeMode, head: string): Promise<void>;
	openFailureItem(input: FailureItemInput): Promise<string>;
}

export interface MergePartsOptions {
	pr: number;
	item: string;
	target?: string;
	receiptRef?: string;
	dryRun?: boolean;
}

export interface MergePartsOutcome {
	status: 'merged' | 'dry-run-pass' | 'refused';
	pr: number;
	target: string;
	mode?: MergeMode;
	head?: string;
	gate?: MergeGateName;
	reason?: string;
	trackerItem?: string;
}
