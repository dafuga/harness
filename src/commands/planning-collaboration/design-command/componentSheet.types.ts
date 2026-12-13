/** One declared prop of a component, read from its instance script. */
export type SheetProp = {
	name: string;
	type: string;
	optional: boolean;
	/** Source text of the declared default, or null when the prop declares none. */
	defaultText: string | null;
	kind: 'value' | 'callback' | 'snippet';
};

/** The actual contract of one component file: declared props plus its module example. */
export type ComponentContract = {
	name: string;
	/** Project-root relative path of the .svelte file. */
	path: string;
	uid: string | null;
	tier: string | null;
	props: SheetProp[];
	/** Value imports of sibling .svelte components, as module names. */
	composed: string[];
	/** Decoded module `example` export; null when the component declares none. */
	example: Record<string, unknown> | null;
};

/** One contract-derived variant of the example props. */
export type SheetState = {
	id: string;
	label: string;
	/** Why this state exists, from the declared contract. */
	basis: string;
	/** Prop patches over the example; values come only from declared types. */
	patch: Record<string, unknown>;
};

/** One recorded factory binding that names a component file. */
export type FactoryOwnershipRecord = {
	source: string;
	plan: string | null;
	target: string | null;
	component: string;
	prop: string | null;
	factory: string;
	step: string | null;
};

/** Factory ownership for one component: direct records, composing importers, searched files. */
export type FactoryOwnership = {
	records: FactoryOwnershipRecord[];
	composedBy: string[];
	searched: string[];
};

/** What one rendered preview shows: a size, a state and the written files. */
export type SheetPreview = {
	label: string;
	width: number;
	height: number;
	artboard: string;
	png: string | null;
};

/** CLI options of `harness design component-sheet`. */
export type ComponentSheetCliOptions = {
	from?: string;
	out?: string;
	skipPng?: boolean;
	json?: boolean;
};

/** The receipt of one component sheet build. */
export type ComponentSheetResult = {
	name: string;
	path: string;
	outDir: string;
	sheetHtml: string;
	previews: SheetPreview[];
	ownership: FactoryOwnership;
	errors: string[];
};
