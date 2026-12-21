// @harness-uid u_sbz3zzk4fx
export interface ScratchSweepRoot {
	path: string;
	matchAll: boolean;
}

export interface ScratchSweepOptions {
	roots?: readonly ScratchSweepRoot[];
	uid?: number;
	nowMs?: number;
	maxAgeMs?: number;
	apply?: boolean;
	inUsePaths?: () => ReadonlySet<string>;
}

export interface ScratchSweepResult {
	apply: boolean;
	maxAgeMs: number;
	candidates: string[];
	removed: string[];
	skippedInUse: string[];
	skippedRecent: string[];
	errors: string[];
}

export interface SweepContext {
	uid: number;
	nowMs: number;
	maxAgeMs: number;
	apply: boolean;
	inUse: ReadonlySet<string>;
}
