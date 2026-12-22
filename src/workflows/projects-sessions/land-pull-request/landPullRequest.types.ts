export type GitExec = (args: string[], dir?: string) => Promise<string>;

export interface LandPullRequestOptions {
	pr: number;
	item?: string;
	skipTests?: boolean;
	acceptTolerances?: boolean;
	by?: string;
	full?: boolean;
	prDiff?: boolean;
	/** Parts this change builds. They must reach their design target to land. */
	targets?: string[];
	share?: 'all' | 'local';
	repo?: string;
	cwd?: string;
	maxRetries?: number;
	json?: boolean;
	signal?: AbortSignal;
}

export interface PullRequestInfo {
	number: number;
	title: string;
	state: 'OPEN' | 'MERGED' | 'CLOSED';
	isDraft: boolean;
	baseRefName: string;
	headRefName: string;
	headRefOid: string;
	isCrossRepository: boolean;
	mergeCommit: { oid: string } | null;
	url?: string;
}

export interface UnitFailureRow {
	id: string;
	elapsedMs: number;
	host?: string;
	match?: number;
	designPassed?: boolean;
	designError?: string;
	error?: string;
}

export interface UnitRunReceipt {
	head: string;
	tree: string;
	base?: string;
	passed: boolean;
	total: number;
	cached: number;
	elapsedMs: number;
	rows: UnitFailureRow[];
	gate?: LandGate;
}

export interface LandGateFinding {
	id: string;
	reason: string;
	match?: number;
	baseMatch?: number;
}

export interface LandGate {
	blocking: LandGateFinding[];
	known: LandGateFinding[];
}

export interface UnitRunRequest {
	worktree: string;
	commit: string;
	base?: string;
	/** The commit this change must not score worse than. */
	against: string;
	targets?: string[];
	full?: boolean;
	share?: 'all' | 'local';
}

export interface LandAttemptSummary {
	attempt: number;
	base: string;
	head: string;
	testBase?: string;
	total: number;
	executed: number;
	cached: number;
	elapsedMs: number;
}

export interface LandStepTimings {
	prReadMs: number;
	fetchMs: number;
	worktreeMs: number;
	unitsMs: number;
	pushMs: number;
	mergeMs: number;
	finalizeMs: number;
}

export interface LandResult {
	status: 'merged';
	repo: string;
	pr: number;
	item?: string;
	baseBranch: string;
	baseSha: string;
	headSha: string;
	mergeSha: string;
	rebased: boolean;
	skippedTests: boolean;
	skippedBy?: string;
	acceptedTolerances: boolean;
	acceptedBy?: string;
	toleratedUnits: string[];
	testsRun: number;
	testsTotal: number;
	testsCached: number;
	/** Units that already fail on the base branch. */
	knownFailures: number;
	elapsedMs: number;
	steps?: LandStepTimings;
	attempts: number;
	historyUpdated: boolean;
	note: string;
}

export interface LandGitAdapter {
	resolveRepo(): Promise<string>;
	readPull(repo: string, pr: number): Promise<PullRequestInfo>;
	fetchRefs(baseBranch: string, headRefName: string, pr: number): Promise<void>;
	remoteBranchSha(branch: string): Promise<string>;
	createWorktree(commit: string): Promise<string>;
	removeWorktree(worktree: string): Promise<void>;
	isAncestor(ancestor: string, descendant: string, cwd?: string): Promise<boolean>;
	rebase(worktree: string, base: string): Promise<{ head: string; rebased: boolean }>;
	treeSha(worktree: string, commit: string): Promise<string>;
	pushBranch(worktree: string, headRefName: string, expectedOid: string): Promise<void>;
	mergePull(repo: string, pr: number, head: string): Promise<void>;
	diffSummary(worktree: string, base: string, head: string): Promise<string>;
	gitCommonDir(): Promise<string>;
	defaultActor(): Promise<string>;
}

export interface LandUnitAdapter {
	readBranchLastTested(gitCommonDir: string, branch: string): string | undefined;
	recordBranchLastTested(gitCommonDir: string, branch: string, head: string): void;
	runUnits(request: UnitRunRequest): Promise<UnitRunReceipt>;
}

export interface LandTrackerReporter {
	postNote(item: string, text: string): Promise<boolean>;
}

export interface LandFailureDetails {
	status: 'failed';
	repo: string;
	pr: number;
	headSha: string;
	failedUnits: UnitFailureRow[];
	total: number;
	elapsedMs: number;
}

export interface LandDependencies {
	git: LandGitAdapter;
	units: LandUnitAdapter;
	tracker: LandTrackerReporter;
	now?: () => number;
}

export interface LandAttemptContext {
	options: LandPullRequestOptions;
	deps: LandDependencies;
	repo: string;
	gitCommonDir: string;
	skippedBy?: string;
	acceptedBy?: string;
	previousTestedBase?: string;
	attempt: number;
	started: number;
	now: () => number;
}
