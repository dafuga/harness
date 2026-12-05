// @harness-uid u_kw7hf3onif
/** One flat colour as 0xRRGGBB and the pixels it covers. */
export type Fill = [colour: number, pixels: number];

/** The flat colours of a picture: per region of a coarse grid, and over the whole picture. */
export interface PictureFills {
	cols: number;
	rows: number;
	/** Pixels of the whole picture. */
	pixels: number;
	regions: Fill[][];
	whole: Fill[];
}

/** Where a drawing's fills differ from its reference's. */
export interface FillGaps {
	regions: number;
	/** Regions where the reference has a fill the drawing lacks there and around it. */
	missing: { col: number; row: number; fill: number }[];
	/** Large fills of the drawing that the reference has far less of, with the share in each. */
	added: { fill: number; share: number; wanted: number }[];
}

/** A layout's own reference picture and its fills, counted once for every attempt. */
export interface ReferenceShot {
	bytes: Buffer;
	fills: PictureFills;
}
