// @harness-uid u_l4boo5duio
export interface ReceiptRules<R, O extends string> {
	/** Returns the receipt, or `undefined` when it is missing or malformed. */
	parse: (value: unknown) => R | undefined;
	/** The factory's pure rule: which accepted outcome this receipt proves, if any. */
	match: (receipt: R) => O | undefined;
}

export type ReceiptResult<R, O extends string> =
	| { confirmed: true; outcome: O; receipt: R }
	| { confirmed: false };
