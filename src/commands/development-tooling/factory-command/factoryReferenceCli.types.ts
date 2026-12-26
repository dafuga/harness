export interface CheckFactoriesCliOptions {
	prototype?: string;
	manifest?: string;
	design?: string[];
	page?: string;
	json?: boolean;
}

export interface FactoryRefFinding {
	code: string;
	severity: 'error' | 'warning';
	factory?: string;
	page?: string;
	component?: string;
	source?: string;
	message: string;
}

export interface FactoryReferenceCheckResult {
	valid: boolean;
	phase: 'plan' | 'build-start' | 'build-end' | 'cli';
	checkedSources: string[];
	checkedPages: string[];
	checkedFactories: string[];
	errors: FactoryRefFinding[];
	warnings: FactoryRefFinding[];
	findings: FactoryRefFinding[];
	summary: string;
}

export interface FactoryReferenceCheckInput {
	root: string;
	phase?: 'plan' | 'build-start' | 'build-end' | 'cli';
	target?: string;
	prototypePath?: string;
	manifestPath?: string;
	designPaths?: string[];
}
