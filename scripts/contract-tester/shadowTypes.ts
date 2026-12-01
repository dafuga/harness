import type { BrowserRowSpec } from './browserRowTypes';

export type ShadowVerdict =
	| 'proven'
	| 'refused'
	| 'contract-defect'
	| 'not-expressible'
	| 'timeout';

export type FailureStage = 'bind/setup' | 'mount' | 'action' | 'transcript' | 'assertion';

export interface LockedEvidence {
	lane?: 'node' | 'browser';
	values?: unknown[];
	throws?: unknown;
}

export type NodeSsrCheck =
	| { kind: 'count'; selector: string; equals: number }
	| { kind: 'text'; selector: string; equals?: string; contains?: string }
	| { kind: 'attr'; selector: string; name: string; equals: string | null }
	| { kind: 'hasAttr'; selector: string; name: string; equals: boolean }
	| { kind: 'hasClass'; selector: string; name: string; equals: boolean };

export interface NodeSsrSpec {
	pkgDir: string;
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	checks: NodeSsrCheck[];
}

export interface LockedRow {
	caseId?: string;
	kind: string;
	title?: string;
	state?: string;
	subject?: string;
	arrange: string;
	call: string;
	assert: string;
	evidence?: LockedEvidence;
	browser?: BrowserRowSpec;
	ssr?: NodeSsrSpec;
}

export interface LockedTaskDoc {
	id?: string;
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
	timedOut: number;
	notExpressible: number;
	rows: RowShadowResult[];
}
