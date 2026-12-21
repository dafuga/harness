// @harness-uid u_srmhlkz2lx
export type FactorySide = 'client' | 'server' | 'shared' | 'host';

export type FactoryGroupKind = 'shared' | 'platform' | 'server';

export type FactoryRefSeverity = 'error' | 'warning';

export type FactoryRefFindingCode =
	| 'missing-factory'
	| 'planned-factory'
	| 'missing-built-factory'
	| 'page-uses-unlisted-factory'
	| 'design-lists-unused-factory'
	| 'wrong-side-placement'
	| 'platform-mismatch'
	| 'component-references-factory'
	| 'interface-mismatch';

export interface DeclaredFactoryRef {
	name: string;
	side: FactorySide;
	group: FactoryGroupKind;
	platform?: string;
	planned: boolean;
	plannedReason?: string;
	source: string;
	page?: string;
	viaShell?: boolean;
	inputs?: string[];
	outputs?: string[];
	modules?: string[];
}

export interface DeclaredComponentInfo {
	name: string;
	props: string[];
	factoryRefs: string[];
	dataParts: string[];
}

export interface PageDesignDeclaration {
	page: string;
	source: string;
	factories: DeclaredFactoryRef[];
	components: DeclaredComponentInfo[];
	dataParts: string[];
}

export interface ParsedDesignSpec {
	sources: string[];
	pages: PageDesignDeclaration[];
	standaloneFactories: DeclaredFactoryRef[];
	componentProps: Map<string, string[]>;
}

export interface RepoFactoryInfo {
	name: string;
	hasDesignJson: boolean;
	hasSourceFile: boolean;
	built: boolean;
	placements: string[];
	side: 'client' | 'server' | 'mixed' | 'unknown';
	relaysApiRoute?: string;
	inputs: string[];
	outputs: string[];
	modules: string[];
	summary: string;
	planned: boolean;
	plannedReason?: string;
}

export interface FactoryCallSite {
	file: string;
	factory: string;
	passedKeys: string[];
}

export interface ComponentFactoryImport {
	file: string;
	component: string;
	factories: string[];
}

export interface PageWiringInfo {
	page: string;
	file: string;
	imports: string[];
	calls: FactoryCallSite[];
	dataParts: string[];
}

export interface RepoWiringState {
	factories: Map<string, RepoFactoryInfo>;
	workerFactories: Set<string>;
	priorNames: Map<string, string>;
	apiRoutes: Map<string, string[]>;
	pages: PageWiringInfo[];
	componentImports: ComponentFactoryImport[];
	platformIds: Set<string>;
	configuredPlatforms: Set<string>;
	platformStatuses: Map<string, string>;
	platformAdapters: Map<string, string[]>;
}

export interface FactoryRefFinding {
	code: FactoryRefFindingCode;
	severity: FactoryRefSeverity;
	factory?: string;
	page?: string;
	component?: string;
	source?: string;
	message: string;
}

export interface FactoryReferenceCheckOptions {
	root: string;
	phase?: 'plan' | 'build-start' | 'build-end' | 'cli';
	target?: string;
	prototypePath?: string;
	manifestPath?: string;
	designPaths?: string[];
}

export interface FactoryReferenceCheckValidatorResult {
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
