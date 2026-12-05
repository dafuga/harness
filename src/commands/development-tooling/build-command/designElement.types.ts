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
	/** A field's placeholder, kept apart from the name in `label`; plans before this joined them. */
	placeholder?: string;
	text: string;
	rect: DesignBox;
}

/** A control row of a field: the placeholder the design shows in it, the field's own text. */
export interface FieldRow {
	placeholder?: string;
}

/** The look of a field the artboard draws with the focus in it: the tester focuses the built one. */
export interface Focused {
	focused?: true;
}

/** The design element(s) at the root of one part's crop, as `check.json` names them. */
export interface PartRoots {
	name: string;
	image?: string | null;
	elementIds: string[];
}
