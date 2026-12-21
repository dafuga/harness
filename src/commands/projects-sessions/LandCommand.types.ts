export interface LandCommandFlags {
	mode?: string;
	batch?: string;
	item?: string;
	skipTests?: boolean;
	acceptTolerances?: boolean;
	by?: string;
	reason?: string;
	full?: boolean;
	target?: string[];
	share?: string;
	json?: boolean;
}
