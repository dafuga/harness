// @harness-uid u_kw7hf3onif
import type { DesignBox, PartRows } from '../buildPartRows.types';

/** One section of a part: a named box, measured from the top left corner of the part's own box. */
export interface PartSection {
	name: string;
	box: DesignBox;
	/** Boxes inside it that other sections hold: they are left out of this one. */
	without?: DesignBox[];
}

/** How far one section of the built picture looks from the same section of the design. */
export interface SectionScore {
	name: string;
	box: DesignBox;
	/** The share of the section, 0 to 1, that looks clearly different after smoothing. */
	score: number;
	flagged: boolean;
}

/** The section-level look of a part: every section's score and the ones that clearly differ. */
export interface SectionsMeasure {
	/** Where the sections came from: the plan's rows, or a fixed grid when it names too few. */
	source: 'plan' | 'grid';
	/** The top left corner of the part's own box in the built picture: the sections start there. */
	at: { x: number; y: number };
	flagged: string[];
	scores: SectionScore[];
}

/** The size of a part's own box. */
export type SectionSize = Pick<DesignBox, 'width' | 'height'>;

/** What of a part's fixed rows its sections are read from. */
export type PlannedSections = Pick<PartRows, 'rows' | 'box' | 'region'>;

/** A picture as smoothed Lab colours: each pixel is the mean of the pixels around it. */
export interface SmoothedPicture {
	width: number;
	height: number;
	lab: Float32Array;
}

/** A smoothed picture and the top left corner of the part's own box in it. */
export interface HeldPicture {
	picture: SmoothedPicture;
	at: { x: number; y: number };
}
