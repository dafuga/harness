export interface Shot {
	id: string;
	part: string;
	kind: 'page' | 'component';
	route: string;
	viewport: 'phone' | 'desktop';
	state: string;
}
export interface UnitJob {
	id: string;
	shot?: Shot;
	testFile?: string;
	factory?: string;
	module?: string;
	files: string[];
}
export interface Receipt {
	host?: string;
	match?: number;
	exactMatch?: number;
	perceptualMatch?: number;
	designTarget?: number;
	toleranceApplied?: boolean;
	offsetX?: number;
	offsetY?: number;
	buildMatch?: number;
	buildPassed?: boolean;
	proposalKey?: string;
	buildProposed?: boolean;
	designPassed?: boolean;
	designRequired?: boolean;
	designError?: string;
	id: string;
	elapsedMs: number;
	error?: string;
}
export interface Manifest {
	schemaVersion: number;
	prototype: { artifact: string; version: string; sha256: string };
	approval: { status: string; approvedBy: string; approvedAt: string; proofSha256: string };
	mockFixture: { sha256: string; designOnlyHidden?: boolean };
	viewports: Partial<
		Record<Shot['viewport'], { width: number; height: number; deviceScaleFactor: number }>
	>;
	crops: Record<
		string,
		Omit<Shot, 'route'> & {
			file: string;
			sha256: string;
			bytes: number;
			width: number;
			height: number;
		}
	>;
	missing?: unknown[];
}
export interface UnitRunOptions {
	commit?: string;
	base?: string;
	full?: boolean;
	share?: string;
}
export interface UnitSelection extends UnitRunOptions {
	pages?: string[];
	pageSlots?: number;
	design?: boolean;
	changed?: string[];
	only?: string;
	trial?: boolean;
	list?: boolean;
}
