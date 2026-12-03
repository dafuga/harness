// @harness-uid u_kw7hf3onif

/**
 * What the contract stage read for the rows it fixed: the blob of the approved desktop artboard,
 * the size it was rendered at, and of how many elements the look and style were read.
 */
export interface LookRead {
	blob: string;
	viewport: { width: number; height: number };
	elements: number;
}

/** Rows that say what was read for them. Rows without the record prove nothing: no part passes. */
export interface ReadRows {
	read?: LookRead;
}
