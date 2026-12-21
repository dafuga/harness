// @harness-uid u_kw7hf3onif
export interface DesignSourcesSnapshot {
	prototypeFiles: Array<{ source: string; kind: 'html' | 'json'; content: string }>;
	hubContracts?: { source: string; content: string };
	designSheets: Array<{ source: string; content: string }>;
}

export interface RepoSnapshotPayload {
	factoryJsons: Array<{ name: string; content: string }>;
	builtFactories: string[];
	sourceFactories: string[];
	dispatchText?: string;
	trackerText?: string;
	platformsJson?: string;
	adapterPaths: string[];
	pageFiles: Array<{ file: string; component: string; content: string }>;
	componentFiles: Array<{ file: string; component: string; content: string }>;
	nonTestSources?: Array<{ file: string; content: string }>;
}

export interface SnapshotOptions {
	root: string;
	prototypePath?: string;
	manifestPath?: string;
	designPaths?: string[];
}
