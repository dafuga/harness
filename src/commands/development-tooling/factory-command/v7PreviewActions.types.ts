export interface V7PlanActionBinding {
	prop: string;
	label?: string;
	route?: string;
	apiRequest?: string;
	factory: string;
	step: string;
}

export type V7ActionKind = 'route' | 'filter' | 'local-toggle' | 'operation' | 'disabled';

export interface V7ClassifiedAction {
	prop: string;
	label: string;
	factory: string;
	step: string;
	kind: V7ActionKind;
	route?: string;
	method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path?: string;
	filterKey?: string;
	filterValue?: string;
	disabledReason?: string;
}

export interface V7PageActionPlan {
	routes: V7ClassifiedAction[];
	filters: V7ClassifiedAction[];
	localToggles: V7ClassifiedAction[];
	operations: V7ClassifiedAction[];
	disabled: Array<{ prop: string; reason: string }>;
}
