// @harness-uid u_kw7hf3onif

export interface StoredSharedPart {
	name: string;
	description?: string;
	usedBy?: string[];
	decision?: string;
	designMatch?: string | null;
	library?: string;
	plannedBy?: string;
}

export interface StoredModulePart {
	name: string;
	description?: string;
	repoPath?: string;
	status?: string;
	plannedBy?: string;
}

export interface StoredPlanRun {
	result?: {
		name?: string;
		designRevision?: string;
		imageFolder?: string;
		shared?: StoredSharedPart[];
		data?: StoredModulePart[];
	};
	check?: { passed?: boolean };
}

export interface StoredMark {
	part?: string;
	mark?: string;
	component?: string;
	owner?: string;
}
