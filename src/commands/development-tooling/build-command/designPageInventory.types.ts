// @harness-uid u_kw7hf3onif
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

export interface DesignPageInventory {
	pages: DiscoveredPageEntry[];
	flagged: FlaggedPageEntry[];
	approved: string[];
}

export interface DiscoverPagesOptions {
	includeApproved?: boolean;
}

export interface PageSummary {
	purpose: string;
	keyElements: string[];
}
