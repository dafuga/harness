// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type { LayoutCopy } from './partLayout.types';
import type { PartLookSight, SeenLook } from './partLook.types';
import type { PictureFacts } from './partPicture.types';
import type { StyleFacts } from './partStyle.types';

/** Left, top, right and bottom edges in page pixels. */
export type Edges = [number, number, number, number];

/** One piece of text in the page, with why a person cannot see it ('' when they can). */
export interface SeenText {
	text: string;
	hidden: string;
	edges: Edges | null;
	/** The element that holds the text: only inside the page, never part of an answer. */
	el?: Element;
}

/** One control in the page, by its role and accessible name. */
export interface SeenControl {
	role: string;
	name: string;
	hidden: string;
	edges: Edges | null;
	/** The control itself: only inside the page, never part of an answer. */
	el?: Element;
}

/** What the page shows for one wanted text or control. */
export interface Sighting {
	ok: boolean;
	seen: string;
	edges: Edges | null;
	/** How many times the page shows it: order is judged only for what is shown once. */
	count: number;
	/** How it looks, for the checks against the approved artboard. */
	look?: SeenLook;
	/** The style of the element that shows it: its text, and the box it or a chip around it paints. */
	style?: StyleFacts;
}

export interface WantedRow {
	kind: 'text' | 'control';
	role?: string;
	value: string;
	/** The design tokens the row is painted with; `focused` when the design draws the field focused. */
	look?: { paint?: string[]; focused?: boolean };
}

/** One visible text that overflows its part container or is horizontally clipped. */
export interface ClippedText {
	text: string;
	fullWidth: number;
	shownWidth: number;
}

/** The page's answer for a list of rows and a list of loose values. */
export interface PageSight extends Partial<PartLookSight> {
	rows: Sighting[];
	/** The first screen as it is painted, when asked. */
	screen?: PictureFacts;
	/** Per value: 'text' when shown as text, 'name' when it names a control, '' when neither. */
	values: string[];
	/** Per value: how many times a person sees it, as text or else as the name of a control. */
	valueTimes?: number[];
	/** The box around everything the part rendered. */
	built: Edges | null;
	/** The style of the part's root: the box that holds all it shows; null when it shows nothing. */
	root?: StyleFacts | null;
	/** The colour of every visible fill of the part, as seen on white. */
	colours?: string[];
	/** Every text of the part a person can see, in page order. */
	texts: string[];
	/** Per loose text: whether it is struck through, or null unless the part shows it exactly once. */
	struck?: (boolean | null)[];
	/** How wide the document is, in pixels: wider than the viewport, it scrolls sideways. */
	wide?: number;
	/** What reaches furthest past the right edge of the viewport, in words; '' when nothing does. */
	over?: string;
	/** The part's box in the proof picture the tester took of it; never part of the page's answer. */
	pictured?: DesignBox;
	/** Where a layout shows the placeholder child it was passed; null when it shows none. */
	slot?: Edges | null;
	/** Rows of shared layout parts drawn outside the shared component; set by the tester's page. */
	copies?: LayoutCopy[];
	/** Widest visible painted extent inside the part root (including overflowing descendants). */
	contentWidth?: number;
	/** Visible texts truncated by horizontal overflow or clipping inside the part root. */
	clippedTexts?: ClippedText[];
}
