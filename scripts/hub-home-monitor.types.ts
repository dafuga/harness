export type HomeCheck = 'current' | 'stale' | 'unverified';

export interface MonitorState {
	condition: HomeCheck;
	since: number;
	alerted: boolean;
}

export type Notify = (condition: Exclude<HomeCheck, 'current'>, since: number) => Promise<void>;
