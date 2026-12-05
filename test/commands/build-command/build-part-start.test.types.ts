export interface LaunchEvent {
	state: 'waiting' | 'started' | 'stalled';
	launch: number;
	waitedMs: number;
	reason?: string;
}
export interface Turn {
	signal: AbortSignal;
	launch: (event: LaunchEvent) => void;
	end: (result: object) => void;
}
