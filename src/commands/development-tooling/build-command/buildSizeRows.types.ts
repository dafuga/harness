// @harness-uid u_kw7hf3onif
import type { ContractRow } from './buildPartRows.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type { PictureFacts } from './part-tester/partPicture.types';

/** A section that draws rows of the phone artboard, and the rows it is judged on first. */
export interface PhoneShare {
	part: string;
	rows: string[];
}

/**
 * What an approved narrower artboard (the phone's, or the tablet's) shows, read by script at the
 * contract stage: the page at that size is that artboard, not the desktop layout stacked, and a
 * section is its share of it. Rows are `p<n>` on the phone and `t<n>` on the tablet.
 */
export interface PhoneFacts {
	/** The size the artboard declares. */
	width: number;
	height: number;
	/** The texts and controls it shows, with their boxes there: all, or a section's. */
	rows: ContractRow[];
	/** Design elements of the part's desktop rows that the artboard does not show in it. */
	absent: string[];
	/** The page only: the sections that own some of its rows. */
	shares?: PhoneShare[];
	/** The icons the artboard draws, as `pi<n>` or `ti<n>`. */
	icons?: PartIcon[];
	/** The page only: its first screen as the artboard paints it. */
	ground?: PictureFacts;
}

/** Why a build read no facts of a size or theme: that one is looked at at most, not judged. */
export interface SizeReasons {
	/** Why the page has no phone facts: no phone artboard, or it could not be read. */
	phone?: string;
	/** Why the page has no tablet facts, in the same words. */
	tablet?: string;
	/** Why nothing is judged in the dark theme: the design or the plan holds none. */
	dark?: string;
}
