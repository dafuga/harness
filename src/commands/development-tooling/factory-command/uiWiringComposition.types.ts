export interface CompositionBindingRow {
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
}

export interface CompositionRequirement {
	name: string;
	component: string;
	role: string;
	alt?: { name: string; component: string };
}

export interface CompositionSpec {
	page: string;
	required: CompositionRequirement[];
}
