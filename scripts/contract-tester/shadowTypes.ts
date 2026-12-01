import type { BrowserRowSpec } from './browserRowTypes';

export type ShadowVerdict = 'proven' | 'refused' | 'contract-defect' | 'not-expressible';

export type FailureStage = 'bind/setup' | 'mount' | 'action' | 'transcript' | 'assertion';

export interface LockedRow {
	caseId: string;
	kind: string;
	title?: string;
	state?: string;
	subject?: string;
	arrange: string;
	call: string;
	assert: string;
	evidence?: {
		lane?: 'node' | 'browser';
		values?: unknown[];
		throws?: unknown;
	};
	browser?: BrowserRowSpec;
}

export interface LockedTaskDoc {
	id: string;
	module: string;
	instructions: string;
}

export interface RowShadowResult {
	unitId: string;
	caseId: string;
	lane: 'node' | 'browser';
	verdict: ShadowVerdict;
	stage?: FailureStage;
	reason: string;
	screenshotPath?: string;
}

export interface ModuleShadowSummary {
	unitId: string;
	total: number;
	expressible: number;
	proven: number;
	refused: number;
	contractDefect: number;
	notExpressible: number;
	rows: RowShadowResult[];
}
