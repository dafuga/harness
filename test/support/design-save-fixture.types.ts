/** One answered design review of a tracker item, as `tracker show` reports it. */
export interface DesignReview {
	canvas: string;
	revision: string;
	item?: string;
	answer?: string;
	by?: string;
}
