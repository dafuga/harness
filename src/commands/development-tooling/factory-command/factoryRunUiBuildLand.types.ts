export interface BuildLandingSummary {
	status: 'landed' | 'needs-review' | 'skipped-local';
	needsReview: boolean;
	branch?: string;
	prNumber?: number;
	prUrl?: string;
	reason: string;
	reviewSummary: string;
	manualLandCommand?: string;
	recordedAt: string;
}

export interface BuildLandingDeps {
	ensurePr?: (
		branch: string,
		title: string,
		body: string
	) => { number: number; url: string } | null;
	runHarnessLand?: (prNumber: number, item?: string) => { ok: boolean; output: string };
	postTrackerNote?: (item: string, text: string) => boolean;
	markTrackerNeedsReview?: (item: string, summary: string) => boolean;
}
