// @harness-uid u_sbz3zzk4fx
import type { CheckExecutionContextKind } from '../../src/utils/projects-sessions/checkExecutionContext';
import type { SharedCheckCache } from './checkCache';
import type { CheckQueue } from './checkQueue';

export type CheckPriority = 'urgent' | 'normal' | 'low';

export interface CheckRequest {
	id: string;
	repo: string;
	commit: string;
	base?: string;
	item?: string;
	pr?: number;
	owner?: string;
	release: boolean;
	/** Run only these release shards, so two computers can share one release. */
	parts?: string[];
	/** One ID per release shared by several computers. Each claims parts as it has room. */
	share?: string;
	exact?: boolean;
	priority: CheckPriority;
	explicitPriority?: boolean;
}

export interface DefaultBranchCheckFailure {
	checkId: string;
	base: string;
	baseTree: string;
	log?: string;
	confirmedAt: number;
}

export interface CandidateTree {
	parts?: string[];
	share?: string;
	repo: string;
	base: string;
	commit: string;
	tree: string;
}

export interface SharedCheckE2eContainer {
	focus?: string;
	cpus: number;
	memoryMiB: number;
	image: string;
	suite: string;
	profile: string;
	seed: number;
}

export interface SharedCheck {
	id: string;
	command: string[];
	cwd?: string;
	timeoutMs?: number;
	browser?: boolean;
	e2eContainer?: SharedCheckE2eContainer;
}

export interface PackageCheck {
	/** The package directory. Its own check covers format, types, lint, tests, build and audit. */
	root: string;
	/** Root scripts the package check must also run for; their own tests are still selected. */
	scripts: readonly string[];
	script: string;
}

export interface CheckPlan {
	mode: 'focused' | 'release' | 'unknown' | 'invalid';
	checks: SharedCheck[];
	importsChecked?: true;
	reason?: string;
	setup?: SharedCheck[];
	/** Set when this plan covers only part of a release. */
	parts?: string[];
}

export interface CheckObservation {
	id: string;
	key?: string;
	source: 'executed' | 'local-cache' | 'shared-cache' | 'github-ci' | 'not-run';
	/** Set only when the check did not pass. */
	verdict?: 'failed' | 'blocked';
	shard?: string;
	startedAt?: number;
	ms?: number;
	log?: string;
	shardLogs?: string[];
	timeoutRetry?: { log: string; durationMs: number };
}

export interface CheckResult {
	status: 'passed' | 'failed' | 'blocked' | 'cancelled';
	mode?: CheckPlan['mode'];
	/** A partial release is never proof of the whole release. */
	parts?: string[];
	base?: string;
	testedCommit?: string;
	workerRssBytes?: number;
	tree?: string;
	batch: string[];
	checks: CheckObservation[];
	elapsedMs: number;
	detail?: string;
	requiredHost?: string;
	contextKind?: CheckExecutionContextKind;
	failureKind?: 'timeout' | 'unsafe-cleanup';
	failedCheckId?: string;
	defaultBranchFailure?: DefaultBranchCheckFailure;
}

export interface CheckWorkerDependencies {
	/** The candidate executor handles the NUC offer under its own tree lease. */
	routeCandidate?: boolean;
	candidateSlots?: () => Promise<number>;
	run: (
		tree: CandidateTree,
		release: boolean,
		signal: AbortSignal
	) => Promise<Omit<CheckResult, 'batch'>>;
	note: (item: string, text: string) => Promise<void>;
	recordReceipt?: (request: CheckRequest, result: CheckResult) => Promise<void>;
	escalateDefaultBranchFailure?: (request: CheckRequest, result: CheckResult) => Promise<void>;
	recordDefaultBranchFix?: (request: CheckRequest, result: CheckResult) => Promise<void>;
	signal: AbortSignal;
	/** Abort a batch after this long with no running check step (default 30 minutes). */
	stallLimitMs?: number;
}

export interface CheckBatch {
	base: string;
	deps: CheckWorkerDependencies;
	results: Map<string, CheckResult>;
	trees: Map<string, Omit<CheckResult, 'batch'>>;
}

export interface CheckLeaseTarget {
	repo: string;
	remote: string;
	ref: string;
	owner: string;
}

export interface CheckCliDependencies {
	workerEntry?: string;
	home: string;
	note: CheckWorkerDependencies['note'];
	recordReceipt?: CheckWorkerDependencies['recordReceipt'];
	escalateDefaultBranchFailure?: CheckWorkerDependencies['escalateDefaultBranchFailure'];
	recordDefaultBranchFix?: CheckWorkerDependencies['recordDefaultBranchFix'];
	/** Per-client chores: orphan sweep and the no-progress alert. */
	housekeeping?: (item?: string) => () => Promise<'orphaned' | undefined>;
}

export interface CandidateRun {
	queue: CheckQueue;
	candidate: CandidateTree;
	plan: CheckPlan;
	cache: SharedCheckCache;
}

export interface CheckProcess {
	pid: number;
	ppid: number;
	uid: number;
	args: string;
}

export interface QueueStallWatch {
	home: string;
	item: string;
	/** When this client started waiting: the stall cannot be older than that. */
	waitingSince: number;
	now: number;
	alert: (item: string, text: string) => Promise<void>;
	limitMs?: number;
}

export interface CheckHousekeepingDependencies {
	home: string;
	item?: string;
	alert: (item: string, text: string) => Promise<void>;
	processes?: () => CheckProcess[];
	kill?: (pid: number) => void;
	now?: () => number;
	pid?: number;
	uid?: number;
	everyMs?: number;
}
