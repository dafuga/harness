// @harness-uid u_gze65qn66u
/** A component or view scaffold asked for as source text, for a file the caller places itself. */
export interface ScaffoldSourceInput {
	kind: 'component' | 'view';
	name: string;
	/** A component's composition level; a view is always a page. */
	level?: 'molecule' | 'organism';
	/** Where the caller writes the file, from the repository root. */
	path: string;
	/** The native atom library in use, from the repository root; absent for plain markup. */
	atoms?: string;
}
