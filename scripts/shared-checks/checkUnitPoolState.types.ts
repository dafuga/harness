export interface ActiveWarmPoolRecord {
	pid: number;
	socket: string;
	root: string;
	liveDev: boolean;
	trial: boolean;
}

export interface LocalChannelState {
	pin: string;
	uiTree: string;
	liveDev: boolean;
	touch: () => void;
	repin: (nextPin: string, needPreview: boolean) => Promise<boolean>;
	shutdown: () => void;
}

export interface PoolStatusPayload {
	pin: string;
	slots: number;
	trial: boolean;
	liveDev?: boolean;
	uiTree?: string;
	unitReady: boolean;
	unitPid: number;
	capacity: number;
	ready: number;
	busy: number;
}
