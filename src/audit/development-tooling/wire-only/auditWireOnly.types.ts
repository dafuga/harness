// @harness-uid u_aer3gdg2g2
/** One package's resolved access to a ready component. Empty import means package-local. */
export interface WireCatalogUnit {
	source: string;
	import: string;
	atom?: string;
}

export interface WireTarget {
	target: string;
	source: string;
	catalog: readonly WireCatalogUnit[];
}

export interface WireMarkupNode {
	type: string;
	name?: unknown;
	attributes?: unknown;
}

export type WireReport = (rule: string, message: string) => void;
