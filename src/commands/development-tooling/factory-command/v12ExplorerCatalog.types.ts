export type ExplorerFactoryGroup = 'hub-operations' | 'build-pipeline';

export interface ExplorerFactoryTile {
	id: string;
	name: string;
	title: string;
	kind: 'factory';
	group: ExplorerFactoryGroup;
	summary: string;
	stepCount: number;
	steps: Array<{ id: string; summary: string; inputs: string[]; outputs: string[] }>;
}

export interface ExplorerFactoryExclusion {
	name: string;
	reason: 'legacy-page-shaped-factory' | 'retired-factory';
}

export interface ExplorerFactoryCatalog {
	totalScanned: number;
	factories: ExplorerFactoryTile[];
	hubOperations: ExplorerFactoryTile[];
	buildPipeline: ExplorerFactoryTile[];
	excluded: ExplorerFactoryExclusion[];
}
