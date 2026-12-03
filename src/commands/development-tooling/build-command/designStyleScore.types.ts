// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { PictureFills } from './designReferenceFills.types';

/** How a styled drawing measured: its look against the style pictures, its content against the inventory. */
export interface StyleScores {
	/** Share of the drawing's flat colour area in a colour the style pictures use, 0 to 1. */
	style: number;
	contentShown: number;
	contentItems: number;
}

/** What one styled artboard is measured against. */
export interface StyleMeasure {
	size: ArtboardSize;
	palette: PictureFills[];
	/** The distinct inventory texts the drawing must show. */
	texts: string[];
	record: (scores: StyleScores) => void;
}

/** How far a drawing's colours are the style pictures', and its largest colour none of them has. */
export interface StyleMatch {
	score: number;
	odd?: { fill: number; share: number };
}
