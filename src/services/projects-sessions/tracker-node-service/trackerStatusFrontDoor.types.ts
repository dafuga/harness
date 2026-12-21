// @harness-uid u_gvqtr5mdwv

export type TrackerStatusFrontDoorOptions = {
	port: number;
	node: string;
	role: string;
	lifetime: AbortSignal;
	statusProbeMs?: number;
	snapshotIntervalMs?: number;
	readStatus: () => Record<string, unknown> | undefined;
	handle: (request: Request) => Promise<Response> | Response;
};

export type TrackerStatusFrontDoor = {
	port: number;
	refresh: () => void;
	close: () => Promise<void>;
};

export type TrackerWorkerReply =
	| { type: 'ready'; port: number }
	| { type: 'error'; message: string }
	| { type: 'closed' };
