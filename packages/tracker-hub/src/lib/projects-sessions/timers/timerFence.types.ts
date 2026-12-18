export type JobOwnerRole = 'mac' | 'worker' | 'off';

export type FenceAction = 'acquire' | 'renew' | 'release' | 'record';

export interface JobFenceRequest {
	readonly job: string;
	readonly action: FenceAction;
	readonly owner: string;
	readonly generation: number;
	readonly operation: string;
	readonly db_id?: string;
	readonly cursor?: number;
	readonly result?: string;
}

export interface JobFenceReply {
	readonly allowed: boolean;
	readonly generation: number;
	readonly expiresAt: number;
	readonly result?: string;
}

export interface JobOwnerSwitchRequest {
	readonly job: string;
	readonly owner: JobOwnerRole;
	readonly generation: number;
}

export interface JobOwnerSwitchReply {
	readonly ok: boolean;
	readonly owner: JobOwnerRole;
	readonly generation: number;
	readonly error?: string;
}

export interface JobFenceState {
	readonly job: string;
	readonly ownerRole: JobOwnerRole;
	readonly generation: number;
	readonly holder: string | null;
	readonly expiresAt: number;
}

export interface FenceStoreContext {
	readonly dbId: () => string;
	readonly maxSeq: () => number;
	readonly now: () => number;
	readonly ttlMs?: number;
}

export interface FenceRow {
	[key: string]: SqlStorageValue;
	job: string;
	owner_role: string;
	generation: number;
	holder: string | null;
	expires_at: number;
}

export interface EffectRow {
	[key: string]: SqlStorageValue;
	result: string;
}

/**
 * Per-job fence interface aligned with B1 (aa13pd) /sync/job-fence and store.jobs.run.
 * Allows independent development and clean swap-in when B1's shared store lands.
 */
export interface TimerJobFence {
	run<T>(job: string, fn: (sql: SqlStorage, now: number) => T): T | undefined;
	isWorkerOwned(job: string, now: number): boolean;
	workerGeneration(job: string, now: number): number | undefined;
	hasRecordedEffect(job: string, operation: string): boolean;
	recordWorkerEffect(job: string, generation: number, operation: string, result: string): boolean;
}
