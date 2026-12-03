// @harness-uid u_ozmtfxnnar
export type Source = {
	repository: string;
	commit: string;
	viewer?: string;
	branch: string;
	/** Old | new pictures a change run left beside the canvas, by file name. */
	diffs?: string[];
	/** Whether those pictures show a mock drawing no model made. */
	mock?: boolean;
};
