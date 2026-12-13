// @harness-uid u_kw7hf3onif
export type DataModuleOperationKind = 'query' | 'write';

export type DataModuleParamType = 'string' | 'number' | 'boolean' | 'null' | 'unknown';

export interface DataModuleParam {
	name: string;
	type: DataModuleParamType;
}

export interface DataModuleOperation {
	kind: DataModuleOperationKind;
	name: string;
	sql?: string;
	params?: DataModuleParam[];
	returnType?: string;
}

export interface DataModuleColumn {
	name: string;
	sqlType: string;
	tsType: 'string' | 'number' | 'boolean' | 'unknown';
	nullable?: boolean;
	primaryKey?: boolean;
}

export interface DataModuleSchema {
	table: string;
	columns: DataModuleColumn[];
	schemaSha256: string;
	schemaSource?: string;
	verified: true;
}

export interface DataModuleOwnerScope {
	column: string;
	parameter: string;
}

export interface SqlValidationOptions {
	bindCount?: number;
	ownerScope?: DataModuleOwnerScope;
}

export type DataModuleCallerKind =
	| 'route'
	| 'page'
	| 'component'
	| 'service'
	| 'endpoint'
	| 'command'
	| 'action';

export interface DataModuleCaller {
	path: string;
	symbol: string;
	kind: DataModuleCallerKind;
}

export interface DataModuleRequest {
	target: string;
	operation: DataModuleOperation;
	schema: DataModuleSchema;
	ownerScope?: DataModuleOwnerScope;
	caller: DataModuleCaller;
	mock?: boolean;
}

export type PreparedDataModule = {
	ok: true;
	target: string;
	operation: DataModuleOperation;
	schema: DataModuleSchema;
	ownerScope?: DataModuleOwnerScope;
	caller: DataModuleCaller;
	prompt: string;
};

export type CheckedDataModuleOutput = {
	ok: true;
	path: string;
	sha256: string;
	operation: string;
	kind: DataModuleOperationKind;
	table: string;
	caller: DataModuleCaller;
	statements: string[];
};

export type WrittenDataModule = {
	ok: true;
	path: string;
	target: string;
	sha256: string;
};

export type DataModuleActionHandler = (
	root: string,
	request: Record<string, unknown>,
	outDir?: string
) => Record<string, unknown> | Promise<Record<string, unknown>>;

export interface DataModuleIntegrationHooks {
	prepare: (root: string, request: Record<string, unknown>) => PreparedDataModule;
	buildPrompt: (prepared: PreparedDataModule) => string;
	stepPrompt: (
		name: string,
		stepId: string,
		prompt: string,
		facts: Record<string, unknown>
	) => string;
	checkOutput: (prepared: unknown, output: unknown) => CheckedDataModuleOutput;
	write: (root: string, outDir: string, request: Record<string, unknown>) => WrittenDataModule;
	mockGuard: (action: string, request?: Record<string, unknown>) => Promise<never>;
	handlers: Record<string, DataModuleActionHandler>;
}
