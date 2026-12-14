import type { FactoryRunReceipt, GeminiQuotaCheckResult } from './factoryRun.types';
import type { MuseLimiterConfig } from './factoryRunMuseLimiter.types';
import type { HostWorkResult } from './factoryRunTrackerRetry';

export interface RemoteBuildHostProbeResult {
	ok: boolean;
	host: string;
	ranOn: string;
	agySignedIn: boolean;
	load1: number;
	load5: number;
	load15: number;
	cores: number;
	loadBelow15: boolean;
	freeDiskGb: number;
	bunVersion: string;
	slotFolder: string;
	slotFolderExists: boolean;
	slotFolderEntries: number;
	repoHead: string;
	repoClean: boolean;
}

export type RemoteBuildHostExec = (
	program: string,
	args: string[],
	options: {
		cwd: string;
		env: Record<string, string | undefined>;
		timeoutMs: number;
		signal?: AbortSignal;
	}
) => Promise<HostWorkResult>;

export interface RemoteBuildHostProbeOptions {
	remoteRepoDir?: string;
	cwd?: string;
	env?: Record<string, string | undefined>;
	exec?: RemoteBuildHostExec;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

export interface RemoteBuildHostRunOptions {
	host: string;
	factoryName: string;
	outDir: string;
	model: string;
	modelReason?: string;
	flow?: string;
	planPath?: string;
	stepsDir?: string;
	findingsFile?: string;
	baseDir?: string;
	trackerItem?: string;
	resume?: boolean;
	resumeFrom?: string;
	budgetUsd?: number;
	prepareUiBuildBranch?: boolean;
	inputs?: Record<string, unknown>;
	remoteRepoDir?: string;
	expectedCommit?: string;
	pinSourceRepos?: readonly string[];
	cwd?: string;
	now?: () => Date;
	env?: Record<string, string | undefined>;
	exec?: RemoteBuildHostExec;
	signal?: AbortSignal;
	quotaCheck?: () => Promise<GeminiQuotaCheckResult>;
	limiterOverrides?: Partial<MuseLimiterConfig>;
	poolStateDir?: string;
	maxConcurrentBuilds?: number;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

export interface RemoteBuildHostSmokeResult {
	ok: boolean;
	status: 'smoke' | 'failed';
	host: string;
	ranOn: string;
	commit: string;
	cliEntry: string;
	passedSteps: string[];
	nextStep?: string;
	smokeMessage: string;
	planCommit?: string;
	planTransferred?: boolean;
	stagedFiles: number;
	load1: number;
	modelCalls: 0;
	exitCode: number;
	error?: string;
}

export type RemoteBuildHostReceipt = FactoryRunReceipt & {
	buildHost: string;
	ranOn: string;
};
