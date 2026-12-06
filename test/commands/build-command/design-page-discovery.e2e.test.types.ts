export interface DiscoveredPageEntry {
	page: string;
	canvas: string;
	approved: boolean;
	flow?: string;
	purpose: string;
	keyElements: string[];
}

export interface FlaggedPageEntry {
	page: string;
	canvas: string;
	reasons: string[];
	duplicateOf?: string;
}

export interface DesignPagesOutput {
	pages: DiscoveredPageEntry[];
	flagged: FlaggedPageEntry[];
	approved: string[];
}

export interface SeedCanvasSpec {
	slug: string;
	page: string;
	title: string;
	heading: string;
	body: string;
}
