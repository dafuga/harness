// @harness-uid u_kw7hf3onif
export type CropRect = { x: number; y: number; width: number; height: number };
export type Edges = { left: number; top: number; right: number; bottom: number };
/** One selectable row of the rendered design: a visible element, or with tag text a loose run of text inside its parent. */
export type RenderedItem = {
	id: string;
	parent: string;
	tag: string;
	role: string;
	label: string;
	/** A field's placeholder, when it has one: kept apart from the name in `label`. */
	placeholder?: string;
	text: string;
	size: string;
	rect: CropRect;
	/** True when the element draws a background or border of its own. */
	painted: boolean;
	/** Compact visual style signature (background, foreground, border) when painted. */
	style?: string;
	/** True when the element represents embedded/remote content that must stay one opaque part. */
	opaque?: boolean;
	/** True when the design itself hides part of it, behind a box that clips its overflow or past the artboard. */
	trimmed: boolean;
};
export type Elements = RenderedItem[];

export type MeasuredItem = {
	docIndex: number;
	shown: boolean;
	parent: number;
	tag: string;
	role: string;
	label: string;
	placeholder: string;
	mixed: boolean;
	painted: boolean;
	style?: string;
	opaque?: boolean;
	wordless: boolean;
	plain: boolean;
	clips: boolean;
	position: string;
	box: Edges;
	ink: Edges;
	loose: { text: string; box: Edges }[];
};
export type Measured = MeasuredItem[];
