/** One prepared UI target row, mirroring the tester request shape. */
export type UiPartTransportPreparedRow = {
	part: string;
	target: string;
	path: string;
	componentName: string;
	content: string;
	sharedDependencies: string[];
	planSha256: string;
};

/** One state entry in a multi-state single-transport batch. */
import type { UiFilterRule } from './uiWiringFilterRules.types';

export type UiPartStateBatchEntry = {
	state: string;
	visualFixture: Record<string, unknown>;
};

/** One locked building-block file (path + accepted content + sha256) shipped in transport input. */
export type UiPartLockedFile = {
	path: string;
	content: string;
	sha256: string;
};

/** Exact `runUiPartTester` request keys plus the plan pin. */
export type UiPartTransportInput = {
	part: string;
	target: string;
	planCommit: string;
	planSha256: string;
	planPath?: string;
	uiTheme?: 'light' | 'dark';
	'prepared-targets': UiPartTransportPreparedRow[];
	'judge-rows': Record<string, unknown>[];
	'ui-part-code': string;
	'module-test-result': Record<string, unknown>;
	visualFixture?: unknown;
	state?: string;
	stateBatch?: UiPartStateBatchEntry[];
	filterRules?: UiFilterRule[];
	projectId?: string;
	lockedFiles?: UiPartLockedFile[];
};

export type UiPartTransportFile = {
	path: string;
	sha256: string;
	bytes: number;
};

/** Deterministic proof bundle shipped to the configured remote render host. */
export type UiPartTransportManifest = {
	version: 1;
	host: string;
	runId: string;
	part: string;
	target: string;
	planCommit: string;
	planSha256: string;
	planPath?: string;
	uiTheme?: 'light' | 'dark';
	codeSha256: string;
	rowSha256: string;
	visualFixtureSha256?: string;
	stateSha256?: string;
	stateBatchSha256?: string;
	projectIdSha256?: string;
	lockedFilesSha256?: string;
	files: UiPartTransportFile[];
};

export type UiPartTransportStep = {
	id:
		| 'mkdir-remote'
		| 'push-plan-commit'
		| 'push-bundle'
		| 'run-remote'
		| 'fetch-result'
		| 'cleanup-remote';
	argv: string[];
};

/** Fixed argv sequence. Every step runs under the tracker host-work lease. */
export type UiPartTransportPlan = {
	manifest: UiPartTransportManifest;
	stageDir: string;
	localRepoRoot: string;
	remoteRepoDir: string;
	steps: UiPartTransportStep[];
};

export type UiPartTransportRunResult = {
	exitCode: number;
	stdout: string;
	stderr: string;
};

/** Injected command runner. The default (absent) runner refuses to go live. */
export type UiPartTransportRunner = (argv: string[]) => Promise<UiPartTransportRunResult>;

export type UiPartTransportStepResult = UiPartTransportRunResult & { id: string };

export type UiPartTransportOutcome = {
	manifest: UiPartTransportManifest;
	steps: UiPartTransportStepResult[];
	proof: Record<string, unknown>;
};
