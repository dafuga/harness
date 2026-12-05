export interface FakeData {
	replies?: unknown[];
	always?: unknown;
	expectCalls?: unknown[][];
}

export type Case = [name: string, verdict: string, invoke: unknown, evidence?: object];
