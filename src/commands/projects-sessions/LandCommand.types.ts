export interface LandCommandFlags {
	mode?: string;
	batch?: string;
	item?: string;
	skipTests?: boolean;
	acceptTolerances?: boolean;
	by?: string;
	reason?: string;
	full?: boolean;
	prDiff?: boolean;
	target?: string[];
	share?: string;
	repo?: string;
	json?: boolean;
}
