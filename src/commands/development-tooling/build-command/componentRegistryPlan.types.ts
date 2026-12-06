// @harness-uid u_kw7hf3onif

/** What marking reads of a plan part: a published plan's part and a fresh plan's row both fit. */
export interface MarkablePart {
	name: string;
	kind?: string;
	id?: string;
	layoutRole?: string;
	source?: string | null;
	decision?: string;
	designMatch?: string | null;
	plannedBy?: string;
	backdrop?: boolean;
	variant?: string | null;
	crop?: string;
}

/** A plan as marking reads it: its page, its sections, its shared parts and its layout rows. */
export interface MarkablePlan {
	name: string;
	main: MarkablePart[];
	shared: MarkablePart[];
	layout?: MarkablePart[];
}

/** The page a plan is for, its package, and which files its checkout holds already. */
export interface MarkContext {
	page: string;
	package: string;
	exists?: (path: string) => boolean;
}
