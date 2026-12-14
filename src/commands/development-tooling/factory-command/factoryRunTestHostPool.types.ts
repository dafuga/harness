export type TestHostCapability = 'render' | 'headless';

export interface TestHostEntry {
	host: string;
	places: number;
	capabilities: TestHostCapability[];
	sshConfig?: string;
	runAsUser?: string;
	remoteRepoDir?: string;
	remotePlanBareRepoDir?: string;
	useTrackerLease?: boolean;
	released?: boolean;
}

export interface TestHostSlot {
	id: string;
	host: string;
	pid: number;
	acquiredAt: number;
	heartbeatAt: number;
	stageDir?: string;
}

export interface TestHostPoolState {
	version: 1;
	slots: TestHostSlot[];
}

export interface TestHostSlotLease {
	host: string;
	entry: TestHostEntry;
	slotId: string;
	waitedMs: number;
	release: () => Promise<void>;
}

export interface TestHostPoolOptions {
	hosts?: TestHostEntry[];
	capability?: TestHostCapability;
	excludeHosts?: ReadonlySet<string>;
	stateDir?: string;
	staleSlotMs?: number;
	pollMs?: number;
	maxWaitMs?: number;
	stageDir?: string;
	env?: Record<string, string | undefined>;
	now?: () => number;
	sleep?: (ms: number) => Promise<void>;
	isPidAlive?: (pid: number) => boolean;
}

export interface TestHostFailoverResult<T> {
	result: T;
	host: string;
	entry: TestHostEntry;
	triedHosts: string[];
}
