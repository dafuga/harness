// @harness-uid u_lfix3hmbxx
/** A board column, and optionally one card in it, read from a link. */
export interface ColumnLink<T extends string> {
	column: T;
	/** Card key, or null when the link names no card. */
	card: string | null;
}
