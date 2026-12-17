export type TrackerJobName =
	| 'mac-supervisor'
	| 'starts'
	| 'claims'
	| 'landing'
	| 'chief'
	| 'reviews'
	| 'drafts'
	| 'web-push'
	| 'reminders'
	| 'ignore-expiry'
	| 'recurring'
	| 'backup'
	| 'model-status'
	| 'phone-replica';

export type JobOwnerMode = 'mac' | 'worker' | 'off';

export type JobFenceAction = 'acquire' | 'renew' | 'release' | 'record';

/** Matches the B1 (aa13pd) /sync/job-fence request contract. */
export interface JobFenceRequest {
	job: TrackerJobName;
	action: JobFenceAction;
	generation: number;
	operation: string;
	holder: string;
	owner?: Exclude<JobOwnerMode, 'off'>;
	result?: string;
	db_id?: string;
	cursor?: number;
}

/** Matches the B1 (aa13pd) /sync/job-fence reply contract. */
export interface JobFenceReply {
	allowed: boolean;
	generation: number;
	expiresAt: number;
	result?: string;
	duplicate?: boolean;
}

/** Matches the B1 (aa13pd) /admin/job-owner request contract. */
export interface JobOwnerSwitchRequest {
	job: TrackerJobName;
	owner: JobOwnerMode;
	generation: number;
}

export interface JobOwnerSwitchReply {
	allowed: boolean;
	owner: JobOwnerMode;
	generation: number;
	expiresAt: number;
}

export interface JobFenceState {
	owner: JobOwnerMode;
	generation: number;
	expiresAt: number;
	holder: string | null;
}

/** Authoritative per-job lease and idempotent effect fence provided by B1. */
export interface TrackerJobFence {
	fence(request: JobFenceRequest): JobFenceReply;
	setOwner(request: JobOwnerSwitchRequest): JobOwnerSwitchReply;
	ownerOf(job: TrackerJobName): JobFenceState;
}
