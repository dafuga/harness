// @harness-uid u_5ahdtucpbw
export interface FactorySplitRow {
	readonly id: string;
	readonly description?: string;
	/** StatusLabel state that sets the tag's colour, such as done, blocked or running. */
	readonly state?: string;
	/** Words on the tag, such as Built; no tag without a state. */
	readonly stateLabel?: string;
	/** Latest test result; no mark when unknown. */
	readonly tests?: 'pass' | 'fail';
}

export interface FactorySplitSide {
	/** Heading of the group, such as Shared or the server's name. */
	readonly title: string;
	/** Platforms the group runs on. */
	readonly platforms: readonly { readonly id: string; readonly name: string }[];
	readonly factories: readonly FactorySplitRow[];
}
