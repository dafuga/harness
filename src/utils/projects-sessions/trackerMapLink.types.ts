// @harness-uid u_s4ssvkbqel
/** A tracker item's Wayfinder map: one GitHub issue whose sub-issues are its tickets. */
export interface TrackerMapLink {
	owner: string;
	repo: string;
	number: number;
	/** Canonical `https://github.com/<owner>/<repo>/issues/<number>` form. */
	url: string;
}
