export interface LandFactoryRequest {
	mode: 'land' | 'direct' | 'sweep';
	pr?: string;
	batchBranch?: string;
	targets?: string[];
	item?: string;
	skipTests?: boolean;
	acceptTolerances?: boolean;
	by?: string;
	skipReason?: string;
	full?: boolean;
	share?: 'all' | 'local';
	root?: string;
}

export interface LandFactoryResult {
	/** Refused: a step stopped the run, so nothing merged and no receipt was recorded. */
	status: 'merged' | 'blocked' | 'retry' | 'refused';
	mergeCommit: string | null;
	note: string;
	attempts: number;
	/** Milliseconds each step took in the last attempt. */
	steps: Record<string, number>;
}
