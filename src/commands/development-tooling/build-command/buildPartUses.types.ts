// @harness-uid u_kw7hf3onif
import type { LayoutBoards } from './buildLayoutBoard.types';
import type { BuildRows, PartRows, PartRowsInput } from './buildPartRows.types';

/** What the "used by" check reads: the planned parts, their crop roots and the design tree. */
export type PartUsesInput = Pick<PartRowsInput, 'main' | 'shared' | 'visual' | 'elements'> &
	LayoutBoards;

/** A "used by" of the plan the design does not bear out: it draws no such part there. */
export interface UnshownUse {
	/** Plan name of the part whose "used by" names the user. */
	part: string;
	/** Plan name of the part said to compose it. */
	user: string;
}

/** A part's fixed rows with the planned children the design does not draw in it. */
export interface JudgedPartRows extends PartRows {
	/** Plan names of parts whose "used by" names this part, though the design draws none here. */
	unshown?: string[];
}

/** Every part's fixed rows, each with its unshown children. */
export interface JudgedBuildRows extends BuildRows {
	parts: JudgedPartRows[];
}
