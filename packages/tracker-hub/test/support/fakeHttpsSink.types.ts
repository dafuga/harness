import type { ServerResponse } from 'node:http';

export type FakeSinkOutcome = 'online' | 'outage' | 'timeout' | 'lost-ack';

export interface ChiefFenceResult {
	allowed: boolean;
	generation: number;
	expiresAt: number;
	result?: string;
}

export interface FakeSinkContext {
	outcome: () => FakeSinkOutcome;
	calls: FakeSinkCall[];
	effects: FakeSinkCall[];
	receipts: Set<string>;
	openResponses: Set<ServerResponse>;
	log: (message: string) => void;
	notify: () => void;
}

export interface FakeSinkCall {
	id: string;
	generation: string | null;
	authorization: string | null;
	body: Record<string, unknown>;
	outcome: FakeSinkOutcome;
}

export interface FakeHttpsSink {
	readonly url: string;
	readonly calls: FakeSinkCall[];
	readonly effects: FakeSinkCall[];
	readonly logs: string[];
	setOutcome(next: FakeSinkOutcome): void;
	waitForEffects(count: number, timeoutMs?: number): Promise<void>;
	stop(): Promise<void>;
}
