// @harness-uid u_mxay2kte4f
export type PagePartKind = 'page' | 'component' | 'factory' | 'module';

/** What the final prototype says: the only names that may be planned or built. */
export interface PrototypeList {
	version: string;
	components: { name: string; usedBy: string[]; onEveryPage?: boolean }[];
	factories: { name: string; line: { own: boolean; name?: string; module?: string }[] }[];
	modules: { name: string }[];
	/** Old name, the name that does its job now, and why. */
	renamed: [string, string, string][];
}

/** What the code has now. `files` holds more than one path when a job is done twice. */
export interface LivePart {
	kind: PagePartKind;
	name: string;
	files: string[];
	/** Hash of the part and the styles it brings; null while it does not exist. */
	version: string | null;
}

export interface PlannedPart {
	kind: PagePartKind;
	name: string;
	action: 'reuse' | 'refine' | 'build';
	file: string | null;
	version: string | null;
}

export interface PagePlan {
	schemaVersion: 1;
	page: string;
	/** Version of the prototype this plan was made from. */
	prototype: string;
	parts: PlannedPart[];
}
