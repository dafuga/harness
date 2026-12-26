export type ExplorerCodeKind =
	| 'Types'
	| 'Functions'
	| 'APIs'
	| 'Configs'
	| 'Services'
	| 'Models'
	| 'Dependencies'
	| 'Translations'
	| 'Styles'
	| 'Layouts'
	| 'Shells';

export interface ExplorerSharedModuleSummary {
	name: string;
	job: string;
	file: string;
	inputs: string[];
	outputs: string[];
	usedBy: string[];
}

export interface ExplorerDesignStepSummary {
	id: string;
	summary: string;
	kind: string;
	placement: string;
	factories: string[];
}

export interface ExplorerCodeItemSummary {
	id: string;
	title: string;
	kind: ExplorerCodeKind;
	summary: string;
}

export interface ExplorerProjectSummary {
	totalModules: number | null;
	components: number | null;
	usedOnMultiplePages: number | null;
	sharedModules: number | null;
	stepsUsingShared: number | null;
	ownSteps: number | null;
	designSteps: number | null;
}

export interface ExplorerModulesCatalog {
	shared: ExplorerSharedModuleSummary[];
	designSteps: ExplorerDesignStepSummary[];
}
