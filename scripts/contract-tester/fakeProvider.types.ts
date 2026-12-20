export interface FakeCallLogEntry {
	seq: number;
	provider: string;
	operation: string;
	args: unknown[];
	outcome: 'value' | 'undefined' | 'throws' | 'timeout';
	atMs?: number;
}

export type FakeProviderOutcome =
	| { value: unknown }
	| { undefined: true }
	| { throws: { class: string; message: string } }
	| { timeout: { message?: string; afterMs?: number } };

export interface FakeProviderStep {
	provider: string;
	operation: string;
	args: unknown[];
	expect: FakeProviderOutcome;
}

export interface FakeProviderMemberSpec {
	operation: string;
	async?: boolean;
}

export type BuiltInErrorConstructor = new (message?: string) => Error;
