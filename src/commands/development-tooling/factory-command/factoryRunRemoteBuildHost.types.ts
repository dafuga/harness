import type { FactoryRunReceipt, GeminiQuotaCheckResult } from './factoryRun.types';
import type { MuseLimiterConfig } from './factoryRunMuseLimiter.types';
import type { HostWorkResult } from './factoryRunTrackerRetry';

export interface RemoteBuildHostProbeResult {
	ok: boolean;
	host: string;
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
}

export type RemoteBuildHostExec = (
	program: string,
	args: string[],
	options: { cwd: string; env: Record<string, string | undefined>; timeoutMs: number }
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
	resume?: boolean;
	resumeFrom?: string;
	budgetUsd?: number;
	inputs?: Record<string, unknown>;
	remoteRepoDir?: string;
	cwd?: string;
	now?: () => Date;
	env?: Record<string, string | undefined>;
	exec?: RemoteBuildHostExec;
	quotaCheck?: () => Promise<GeminiQuotaCheckResult>;
	limiterOverrides?: Partial<MuseLimiterConfig>;
	poolStateDir?: string;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

export type RemoteBuildHostReceipt = FactoryRunReceipt & {
	buildHost: string;
};
