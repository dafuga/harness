// @harness-uid u_kw7hf3onif

export type StyleSide = 'top' | 'right' | 'bottom' | 'left';

/** One drawn side of a border: its width in pixels, its line, and its colour as seen on white. */
export interface StyleEdge {
	width: number;
	line: string;
	colour: string;
}

/** A border: one edge when all four sides are drawn alike, else each side that is drawn. */
export type StyleBorder = StyleEdge | Partial<Record<StyleSide, StyleEdge>>;

/**
 * The style a person sees on one element, read from its computed style the same way in the
 * approved artboard and in a built part. Only what the element draws is kept: an element that
 * paints no background or border has no box facts, one without text of its own no text facts.
 * Colours are `rgb(r,g,b)` as seen on white, so a see-through colour reads the same on both sides.
 */
export interface StyleFacts {
	/** The painted box, in whole pixels. */
	width?: number;
	height?: number;
	/** The background colour; left out when it is fully see-through or an image. */
	background?: string;
	border?: StyleBorder;
	/** The largest corner radius in pixels; 'pill' when every corner is half the height or more. */
	radius?: number | 'pill';
	/** Padding of the painted box: top, right, bottom, left, in whole pixels; left out when none. */
	padding?: number[];
	/** The element's own text: its colour, its size in pixels and its weight (400 regular, 700 bold). */
	colour?: string;
	fontSize?: number;
	fontWeight?: number;
	/** A field: the colour of the placeholder it shows, read with its opacity. */
	placeholder?: string;
	/** A field: the ring drawn around it. */
	ring?: StyleRing;
	/** A field that holds the focus: `none`, or the outline drawn around it (style, width, colour). */
	outline?: string;
	/**
	 * The space added between its letters, in pixels to a hundredth: 0 when none. Every reading
	 * that states typography exactly writes it, so a contract that holds it is judged on the
	 * numeric weight, the tracking and the line height; one without it as bold against regular.
	 */
	letterSpacing?: number;
	/** The height of one line of its text, in pixels to a tenth; left out when the font's own. */
	lineHeight?: number;
	/** An inline box that takes more than one line: the pieces a person sees of it. */
	fragments?: StyleFragments;
}

/** The pieces of an inline box that wraps: one on each line, cut there or each drawn whole. */
export interface StyleFragments {
	/** How many lines the box is drawn on. */
	count: number;
	/** `box-decoration-break: clone`: every piece has its own corners and padding. */
	clone: boolean;
	/** Cloned: the corner radius and the padding (top, right, bottom, left) of each piece. */
	radius?: number | 'pill';
	padding?: number[];
}

/**
 * A ring around a box: a shadow that only spreads, with no offset or blur, as a focused field
 * has. Its colour is as seen on white; a see-through one also says what it is mixed from, the
 * solid colour and its share in percent, so the worker can write it as a mix of a token.
 */
export interface StyleRing {
	width: number;
	colour: string;
	solid?: string;
	share?: number;
}

/** A field of the approved artboard: its accessible name, its placeholder, and if it holds the focus. */
export interface FieldRead {
	name: string;
	placeholder?: string;
	focused?: true;
}

/** What a colour paints: a fill, a line, text, an icon, a field's placeholder, or its ring. */
export type ColourUse = 'background' | 'border' | 'text' | 'icon' | 'placeholder' | 'ring';

/** One colour a part draws, with the app theme token of that value for the worker to write. */
export interface ColourToken {
	use: ColourUse;
	colour: string;
	/** The exact or nearby same-role theme token; absent when neither was available. */
	token?: string;
	/** Rendered value of a nearby same-role token. The approved board value remains in colour. */
	replacement?: string;
	/** No token has it: the token the design itself draws it with, when it has one. */
	design?: string;
	/** No token has it: the theme token of the nearest value, and that value. */
	nearest?: { token: string; colour: string };
	/** A ring: the percent of the colour that is mixed with transparent, when it is see-through. */
	share?: number;
}

/** The style of a part's crop root, with the design element it was read from. */
export interface RootStyle extends StyleFacts {
	id: string;
}

/** One property the built part draws differently: what the design has and what was seen. */
export type StyleMiss = [expected: string, seen: string];
