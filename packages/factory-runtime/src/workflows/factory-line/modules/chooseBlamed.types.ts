// @harness-uid u_77jpdiqvg4
export interface ChooseBlamedSettings {
	/** Rounds in all, the first one included. */
	maxRounds: number;
	maxBlamed: number;
}

export interface BlameInput {
	/** The newest test result of every item. */
	results: readonly { id?: string; status: 'passed' | 'failed'; reason?: string }[];
	findings: readonly { id?: string; blocking: boolean; text: string }[];
	/** The round that just ended; the first is 1. */
	round: number;
	items: readonly { id: string; dependsOn: readonly string[] }[];
}

export type BlameChoice =
	| { action: 'done' }
	| { action: 'again'; items: { id: string; reasons: string[] }[]; recheck: string[] }
	| {
			action: 'stop';
			reason: 'blamed-unknown' | 'not-tested' | 'too-many' | 'rounds-used';
			items: string[];
	  };
