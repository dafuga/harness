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

/** A painted box with nothing drawn in it, in artboard pixels. */
export interface EmptyBox {
	width: number;
	height: number;
	/** Where its bottom edge is; a ::before or ::after box has no place of its own. */
	bottom?: number;
	/** Whether its corners round it into a dot or a pill. */
	round: boolean;
}
