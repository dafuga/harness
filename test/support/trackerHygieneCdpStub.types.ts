import type { WebSocket } from 'ws';

export interface StubTarget {
	targetId: string;
	url: string;
	hidden: boolean;
	owner?: WebSocket;
}

export interface StubState {
	browserId: string;
	targets: Map<string, StubTarget>;
	createCalls: Record<string, unknown>[];
	options: StubCdpOptions;
}

export interface CdpRequest {
	id: number;
	method: string;
	params?: Record<string, unknown>;
	sessionId?: string;
}

export interface StubCdpOptions {
	failCreate?: boolean;
	failNavigate?: boolean;
}

export interface StubCdpServer {
	origin: string;
	browserId: string;
	targets: () => { targetId: string; url: string }[];
	createCalls: Record<string, unknown>[];
	close: () => Promise<void>;
}
