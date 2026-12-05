// @harness-uid u_fyf7e7kyi5
export interface ProcessRow {
	pid: number;
	parent: number;
	group: number;
	started: string;
	command: string;
}

export interface ManagedProcessTarget {
	panePid?: number;
	token: string;
	attemptDir?: string;
}

export interface TrackedPid {
	pid: number;
	started: string;
}
