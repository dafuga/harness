export type PinPreflightResult = {
	page: string;
	ok: boolean;
	issues: string[];
	files: string[];
};

export type PlanBinding = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
};

export type PlanState = {
	name: string;
	when?: string;
	shows?: string;
	notApplicable?: boolean | string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: unknown;
};

export type PlanContextProp = {
	component: string;
	prop: string;
	reason?: string;
};

export type PlanShape = {
	target: string;
	kind?: 'page' | 'component';
	issues: string[];
	bindings: PlanBinding[];
	contextProps?: PlanContextProp[];
	states: PlanState[];
	design?: Array<{ viewport: string; html: string; css?: string }>;
};

export type PinMinimalSample = {
	files: Array<{ path: string; content: string }>;
	reused?: string[];
};

export type PinPreflightParams = {
	root: string;
	page: string;
	planCommit?: string;
	planSha256?: string;
	planDir?: string;
	planPath?: string;
	approvedPlan?: Record<string, unknown>;
	workDir?: string;
	reusedPaths?: ReadonlySet<string>;
	pinnedCatalogProps?: ReadonlyMap<string, ReadonlySet<string>>;
	minimalSample?: PinMinimalSample;
	requireMinimalSample?: boolean;
};
