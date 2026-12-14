export type RouteParamBinding = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
	module?: string;
	moduleSha256?: string | null;
	definitionSha256?: string | null;
};

export type RouteParamPlan = {
	target?: string;
	kind?: 'page' | 'component';
	bindings: RouteParamBinding[];
	components?: Array<{
		component: string;
		actions: string[];
		fields: string[];
		missingFactories: string[];
	}>;
	states: Array<Record<string, unknown>>;
};
