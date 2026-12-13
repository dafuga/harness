// @harness-uid u_kw7hf3onif
/** One planned binding row (same shape the wiring plan carries). */
export interface DomainBindingRow {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
}

/** A canonical domain step a legacy binding is rewritten to reuse. */
export interface CanonicalStepRef {
	factory: string;
	step: string;
	/** Canonical port when the legacy port is not a canonical output. */
	port?: string;
	apiRequest: string;
}

/** Dry-run retirement verdict for one legacy factory. Nothing is deleted. */
export interface LegacyFactoryPlan {
	factory: string;
	domains: string[];
	canonicalFactories: string[];
	consumers: string[];
	blockers: string[];
	action: 'keep' | 'retire-when-ready';
	dryRun: true;
}

/** Inputs for the retirement dry run; the caller supplies real consumers. */
export interface RetirementInput {
	legacyFactories: string[];
	canonicalReady: ReadonlySet<string>;
	consumers: Record<string, string[]>;
}
