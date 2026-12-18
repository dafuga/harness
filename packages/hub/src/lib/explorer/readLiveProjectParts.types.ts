export type ExplorerFactoryGroup = 'hub-operations' | 'build-pipeline';
export type ExplorerPartStatus = 'Live' | 'Complete' | 'Built' | 'Design only';

export interface ExplorerFactorySummary {
	name: string;
	summary: string;
	group: ExplorerFactoryGroup;
	status: ExplorerPartStatus;
	stepCount: number;
	usedBy: string[];
}

export interface ExplorerUiPartSummary {
	name: string;
	kind: 'page' | 'component';
	group: string;
	path: string;
	status: ExplorerPartStatus;
	usedBy: string[];
}

export interface LiveProjectPartsSnapshot {
	project: string;
	source: 'live';
	counts: {
		pages: number;
		components: number;
		factories: number;
		completeFactories: number;
	};
	pages: ExplorerUiPartSummary[];
	components: ExplorerUiPartSummary[];
	factories: ExplorerFactorySummary[];
}
