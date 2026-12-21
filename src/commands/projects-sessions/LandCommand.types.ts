export interface LandCommandFlags {
	item?: string;
	skipTests?: boolean;
	acceptTolerances?: boolean;
	by?: string;
	full?: boolean;
	prDiff?: boolean;
	target?: string[];
	share?: string;
	repo?: string;
	json?: boolean;
}
