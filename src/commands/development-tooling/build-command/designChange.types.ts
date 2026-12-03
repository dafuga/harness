// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { BuildKind } from './buildStages.types';
import type { Recording } from './designChangeRecord.types';
import type { DrawAttempt, DrawnArtboard } from './designReferenceDrawing.types';
import type { PictureFills } from './designReferenceFills.types';

/** A rectangle of an artboard, in its own pixels. */
export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** One thing a person reads on an artboard: a text with its tag, or a picture or field. */
export interface ArtboardPart extends Box {
	/** What makes two parts the same whatever their place or style: the tag and the plain text. */
	key: string;
	text: string;
}

/** Where a changed artboard differs from the approved one. */
export interface ChangedRegion extends Box {
	/** A part only the new artboard has, one only the old has, or the same parts drawn otherwise. */
	kind: 'added' | 'removed' | 'restyled';
}

/** How a changed artboard measured against the approved one. */
export interface ChangeMeasure {
	/** Old texts still shown, of all, and the missing ones the change named in quotes. */
	texts: { kept: number; total: number; removed: string[] };
	regions: ChangedRegion[];
	/** Share of the drawing's flat colour area in a colour the approved artboard uses, 0 to 1. */
	style: number;
}

/** One approved artboard read at its pinned revision, rendered and measured once. */
export interface ApprovedBoard {
	/** The artboard's file name without `.html`. */
	name: string;
	canvas: string;
	path: string;
	title: string;
	html: string;
	size: ArtboardSize;
	/** The approved artboard as it renders in the light theme. */
	bytes: Buffer;
	sha256: string;
	parts: ArtboardPart[];
	fills: PictureFills;
}

/** The approved design a change starts from. */
export interface ChangeBase {
	revision: string;
	approvalItem: string;
}

/** What a change run produced, how each artboard measured, what it cost and where to review it. */
export interface ChangedDesign {
	mode: 'design';
	operation: 'change';
	status: 'review';
	/** Present when recorded answers were replayed and no model was called. */
	mock?: true;
	page: string;
	canvas: string;
	change: string;
	base: ChangeBase;
	artboards: { name: string; title: string; path: string }[];
	pictures: string[];
	/** Old | new | changed regions, one picture per artboard, beside the canvas. */
	diffs: string[];
	results: (ChangeMeasure & { artboard: string; path: string })[];
	attempts: DrawAttempt[];
	costUsd: number;
	minutes: number;
	run: string;
}

/** The approved design a change is drawn from, read and measured once. */
export interface ApprovedBase {
	base: ChangeBase;
	boards: ApprovedBoard[];
	/** Small pictures of the component library sheets, shown beside each approved artboard. */
	sheets: Buffer[];
}

/** One artboard as a model changed it, its passing picture and how it measured. */
export type Changed = ChangeMeasure & {
	board: ApprovedBoard;
	made: DrawnArtboard;
	picture: Buffer;
};

/** One change run: what is changed, where its evidence goes and whether answers are replayed. */
export interface ChangeRun {
	root: string;
	name: string;
	kind: BuildKind;
	change: string;
	/** The run's evidence folder. */
	folder: string;
	recording?: Recording;
	mock: boolean;
}

/** A model's answer to a change request: pieces of the approved HTML and what replaces each. */
export interface ChangeEdits {
	edits: { find: string; replace: string }[];
}
