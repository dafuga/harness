export type HubHttpMethod = 'DELETE' | 'GET' | 'POST' | 'PUT';

export interface HubFieldProjection {
	name: string;
	optional: boolean;
	typeText: string;
	typeName?: string;
	declarationFile?: string;
	/** Nested expansion for repo-declared types only; absent for external or depth-capped types. */
	type?: HubTypeProjection;
}

export interface HubTypeProjection {
	name: string;
	qualifiedName: string;
	declarationFile: string;
	kind:
		| 'array'
		| 'interface'
		| 'intersection'
		| 'literal'
		| 'object-literal'
		| 'primitive'
		| 'type-alias'
		| 'union';
	text: string;
	fields: HubFieldProjection[];
	/** Union constituents in checker order, or the single element type for arrays. */
	variants?: HubTypeProjection[];
}

export interface HubEndpointProjection {
	path: string;
	method: HubHttpMethod;
	sourceFiles: string[];
	request: HubTypeProjection | null;
	query: HubTypeProjection | null;
	response: HubTypeProjection;
}

export interface HubRealTypesProjection {
	version: 1;
	root: string;
	endpoints: HubEndpointProjection[];
	unresolved: [];
}

export interface HubRealTypesOptions {
	/** Repo-relative seed client files; endpoints are discovered inside them, never listed here. */
	entryFiles?: string[];
}
