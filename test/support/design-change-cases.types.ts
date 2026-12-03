/** The part of a change receipt the per-artboard assertions read. */
export interface ChangeReceipt {
	run: string;
	diffs: string[];
	results: { regions: { y: number }[]; style: number }[];
}
