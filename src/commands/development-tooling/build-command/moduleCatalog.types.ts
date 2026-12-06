// @harness-uid u_kw7hf3onif
export type ModuleStatus = 'exists' | 'new' | 'changes' | 'reuse-planned';

export interface RepoModule {
	path: string;
	summary: string;
}

export interface RepoModuleCatalog {
	entries: RepoModule[];
	allPaths: Set<string>;
}

export interface PlannedModuleInput {
	name: string;
	description: string;
	usedBy: string[];
	repoPath?: string;
	status?: ModuleStatus;
}

export interface PlannedModuleRow {
	name: string;
	description: string;
	usedBy: string[];
	repoPath?: string;
	status: string;
	plannedBy?: string;
}
