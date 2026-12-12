// Reviewed independently of model inputs. Theme is for the tester only.
export type ReviewedVisualEntry = {
	item: string;
	name: string;
	planCommit: string;
	planSha256: string;
	sheetSha256: string;
	responsiveSheetSha256: string;
	theme?: 'light' | 'dark';
	rows: readonly {
		part: string;
		target: string;
		componentChecks: readonly string[];
		appChecks: readonly string[];
	}[];
};
