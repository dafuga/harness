// @harness-uid u_kw7hf3onif
/** exists: shared already; move: written in v1 but private to one command; new: not written yet. */
export type FactorySharedStatus = 'exists' | 'move' | 'new';

/** One shared module the planned factory needs, shown in the sheet's second list. */
export interface FactorySharedModule {
	id: string;
	name: string;
	does: string;
	status: FactorySharedStatus;
	/** Source path of the existing code; null for a new module. */
	where: string | null;
	/** Outside actions of the design this module handles. */
	covers: string[];
	/** Step ids that use it; empty means the whole factory. */
	usedBy: string[];
}

/** A known shared module and the design signals that call for it. */
export interface FactorySharedCatalogEntry {
	id: string;
	name: string;
	does: string;
	status: FactorySharedStatus;
	where: string | null;
	/** Outside action prefixes this module handles. */
	actions?: string[];
	aiSteps?: boolean;
	stepIdPattern?: RegExp;
	stepInput?: string;
	wholeFactory?: boolean;
}
