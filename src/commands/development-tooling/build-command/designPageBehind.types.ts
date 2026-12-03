// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { pageBehindReport } from './designContentInventory';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { DrawnArtboard, PictureCheck } from './designReferenceDrawing.types';
import type { StyleArtboard } from './designStyleInputs.types';

/** The page a dialog, drawer or sheet sits over, as the reader of the old screen reports it. */
export type ReportedBehind = z.output<typeof pageBehindReport>;

/** A saved approved page named as the one a dialog sits over, with its artboards. */
export interface SavedBehind {
	page: string;
	boards: StyleArtboard[];
}

/** The page behind one layout's dialog: its texts, and its saved artboard when the command lays it. */
export interface PageBehindPlan {
	page: string;
	items: string[];
	board?: StyleArtboard;
}

/** One element's computed background, where it lies and how much of the artboard it covers. */
export interface DrawnFill {
	colour: string;
	image: string;
	/** The element is the page behind the dialog or inside it. */
	page: boolean;
	body: boolean;
	share: number;
}

/** What a rendered drawing shows of the page behind its dialog. */
export interface BehindSeen {
	/** The page is in an element marked data-behind and its scrim in one marked data-scrim. */
	marked: boolean;
	text: string;
	/** Share of the artboard where the page behind is the topmost opaque thing, 0 to 1. */
	shown: number;
	/** Largest share of the artboard under one see-through fill outside the page behind. */
	veil: number;
}

/** What was laid or drawn behind a dialog, for the receipt. */
export interface BehindReceipt {
	page: string;
	/** The saved artboard the command laid behind the desktop dialog, when it did. */
	saved?: string;
	shown: Partial<Record<ReferenceLayout, number>>;
}

/** How one styled drawing treats the page behind its dialog; a page of its own changes nothing. */
export interface PageBehind {
	/** What the drawing model of a layout is told about the page behind, to follow its prompt. */
	prompt(layout: ReferenceLayout, width: number): string;
	/** The drawn artboard with the saved page laid behind it, where the command lays one. */
	compose(layout: ReferenceLayout, made: DrawnArtboard): DrawnArtboard;
	/** The picture check of a layout, with the backdrop measured first and the scrim taken off. */
	check(layout: ReferenceLayout, compare: PictureCheck): PictureCheck;
	receipt?: BehindReceipt;
}
