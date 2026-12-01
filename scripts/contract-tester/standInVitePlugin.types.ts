import type { Plugin } from 'vite';

/** The parts of an ESTree import or export statement the import check reads. */
export interface AstNode {
	type: string;
	name?: string;
	value?: unknown;
	source?: AstNode | null;
	specifiers?: AstNode[];
	imported?: AstNode;
	local?: AstNode;
}

export interface ImportUse {
	source: string;
	names: string[];
}

export interface StandInPlugins {
	plugins: Plugin[];
	/** Imports of names a stand-in does not export, recorded while modules were transformed. */
	faults: string[];
}
