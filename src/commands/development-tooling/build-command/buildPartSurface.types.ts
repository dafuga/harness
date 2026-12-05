// @harness-uid u_kw7hf3onif
import type { DesignBox } from './designElement.types';
import type { StyleFacts } from './part-tester/partStyle.types';

/**
 * A box the design paints around several of the part's rows. As a surface it draws a border on
 * three sides or more, or a shadow; as a band it only fills, or draws a line on one or two sides,
 * such as a table row with a line above it.
 */
export interface PartSurface {
	id: string;
	box: DesignBox;
	/** The design elements of the rows inside it. */
	rows: string[];
	/**
	 * What it paints: its size, background, each drawn side of its border, corners and padding.
	 * Absent in a contract written before boxes had a style, for the part's own crop root and for
	 * a box that is a row itself: those are told and judged as the part and as the row.
	 */
	style?: StyleFacts;
	/** It paints no background of its own: the colour of the part that shows through it. */
	ground?: string;
}

/**
 * A character the design draws as text that is no word: a separator between cells, an arrow, a
 * dot. It is fixed markup of the part, never a prop, so it is no row; it is told and judged as
 * that character in its colour.
 */
export interface PartMark {
	id: string;
	value: string;
	box: DesignBox;
	/** How its element draws it: its colour on white, its size and its weight. */
	style: StyleFacts;
}
