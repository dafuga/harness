// @harness-uid u_kw7hf3onif
export interface DesignBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** One element of the plan's design tree (`elements.json`), read from the desktop artboard. */
export interface DesignElement {
	id: string;
	parent: string;
	tag: string;
	role: string;
	label: string;
	text: string;
	rect: DesignBox;
}

/** The design element(s) at the root of one part's crop, as `check.json` names them. */
export interface PartRoots {
	name: string;
	image?: string | null;
	elementIds: string[];
}
