// @harness-uid u_kw7hf3onif
import type { IconLook, PaintSeen, SeenIcon } from './partIcon.types';
import type { FieldRead, StyleFacts } from './partStyle.types';
import type { Edges } from './partVisibility.types';

/** A border as a person sees it: on at least three sides, dashed (or dotted) or solid. */
export type LookBorder = 'dashed' | 'solid' | 'none';

/** A background as a person sees it on white: a strong colour with its hue in degrees, or none. */
export type LookFill = 'none' | { hue: number };

/** The box a control draws: its own, or a bordered or solid box inside or closely around it. */
export interface LookShape {
	width: number;
	height: number;
}

/** How an element draws its own text; each is left out when it would not be that text's. */
export interface TextShape {
	/** The size of its text in pixels. */
	size?: number;
	/** How many lines its text takes: 1 when the design draws it on one line. */
	lines?: number;
}

/** What one element of the approved artboard shows, read the way a built part is read. */
export interface ElementLook extends TextShape {
	shape?: LookShape;
	/** A line through its text, set on it or carried down from an ancestor. */
	struck: boolean;
	border: LookBorder;
	/** Left out when the background is neither a strong colour nor clearly none. */
	fill?: LookFill;
	/** It draws a box around what it holds: a border on three sides or more, or a shadow. */
	surface: boolean;
	/** An artboard's svg: the icon it draws. */
	icon?: IconLook;
	/** An artboard's element: the design tokens whose colour is exactly its background. */
	paint?: string[];
	/** An artboard's element: the box it paints and how it draws its own text, when it does either. */
	style?: StyleFacts;
	/** A field: its accessible name, its placeholder, and whether the artboard draws it focused. */
	field?: FieldRead;
}

/** What the built part shows for one wanted row. */
export interface SeenLook extends TextShape {
	/** A control row: the box the control draws. */
	shape?: LookShape;
	/** A text row: a line through the text. */
	struck?: boolean;
	/** A control row: the border and fill of the control, or of a box within 8px of it. */
	border?: LookBorder;
	fill?: LookFill;
	/** A control row: the hue of every strong fill on the control, around it or inside it. */
	hues?: number[];
	/** A row the design paints with a token: which of its tokens the build paints behind it. */
	paint?: PaintSeen;
}

/** What the built part shows as a whole. */
export interface PartLookSight {
	/** Every visible box: a border on three sides or more, a shadow, or a background. */
	surfaces: Edges[];
	/** The hue of every visible strong fill of at least 16 square pixels. */
	fills: number[];
	/** Every icon a person can see. */
	icons?: SeenIcon[];
	/** Every visible element that paints a background or any side of a border, with what it paints. */
	boxes?: SeenBox[];
	/** Every visible character drawn as text that is no word: a separator, an arrow, a dot. */
	marks?: SeenMark[];
}

/** One painted element of a built part. */
export interface SeenBox {
	edges: Edges;
	style: StyleFacts;
	/** It paints no background of its own: the colour of the part that shows through it. */
	ground?: string;
}

/** One wordless text of a built part, with the colour and size it is drawn in. */
export interface SeenMark {
	text: string;
	style: StyleFacts;
}

/** What a look check expected and what the browser showed; nothing when the two agree. */
export type LookSaid = [expected: string, seen: string] | undefined;
