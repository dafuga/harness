// @harness-uid u_kw7hf3onif
import type { reviewDesignCrops } from './reviewDesignCrops';
import type { Context } from './reviewDesignCrops.types';
import type { SharedPart } from './settleSharedParts.types';
import type { PlannedPiece } from './oversizedParts.types';

export type PlanSections = {
	main: { sections: { name: string; description: string }[] };
	shared: { components: SharedPart[] };
};
export type Review = Awaited<ReturnType<typeof reviewDesignCrops>>;
export type Piece = PlannedPiece & { shared: boolean };
/** What the split did for one oversized part: new children, children it now shares, and any it could not cut. */
export type SplitReceipt = {
	parent: string;
	reason: string;
	children: string[];
	reused: string[];
	unsplit: string[];
};
export type Splitting = {
	context: Context;
	components: SharedPart[];
	review: Review;
	planned: Piece[];
	receipts: SplitReceipt[];
};
