// @harness-uid u_kw7hf3onif

/** A shared component marked new (or reuse-planned) in another pending or approved plan. */
export interface PlannedSharedCandidate {
	name: string;
	component: string;
	description: string;
	owner: string;
	children: string[];
	planFolder: string;
}

/** A non-visual module marked new (or reuse-planned) in another pending or approved plan. */
export interface PlannedModuleCandidate {
	name: string;
	description: string;
	owner: string;
	planFolder: string;
}

/** New shared parts and non-visual modules discovered from other pending/approved plans. */
export interface OtherPlannedCatalog {
	shared: PlannedSharedCandidate[];
	modules: PlannedModuleCandidate[];
}

/** Review arrays whose entries carry part names that must stay in sync on rename. */
export type NamedReview = { pictures: { name: string }[]; visual: { name: string }[] };
