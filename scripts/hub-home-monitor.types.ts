// @harness-uid u_g5hbodhwzs
export type HomeCheck = 'current' | 'stale' | 'signed-out' | 'unverified';

export interface MonitorState {
	condition: HomeCheck;
	since: number;
	alerted: boolean;
	unverifiedReads?: number;
	nextCheckAt?: number;
	backoffStep?: number;
}

export type Notify = (condition: Exclude<HomeCheck, 'current'>, since: number) => Promise<void>;
