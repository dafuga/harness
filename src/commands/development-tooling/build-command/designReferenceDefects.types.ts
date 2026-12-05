// @harness-uid u_kw7hf3onif
/** The drawn box of some text, in artboard pixels. */
export interface TextBox {
	text: string;
	left: number;
	right: number;
	top: number;
	bottom: number;
}

/** What stands beside a chip: its drawn text, and whether it has a fill or border of its own. */
export type ChipLabel = TextBox & { painted: boolean };

/** A chip and what stands before and after it in its parent, if anything does. */
export interface ChipNeighbours extends TextBox {
	before?: ChipLabel;
	after?: ChipLabel;
}
