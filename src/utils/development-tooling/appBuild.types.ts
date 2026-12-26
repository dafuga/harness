export interface AppBuildOptions {
	pages: string[];
	item?: string;
	inputs?: string;
	verifyOnly?: boolean;
	dryRun?: boolean;
	share?: string;
	out?: string;
	publish?: boolean;
}
