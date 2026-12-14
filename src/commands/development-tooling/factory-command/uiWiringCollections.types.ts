// @harness-uid u_kw7hf3onif
/** One planned binding row for a Hub list page (same shape as the wiring plan). */
export interface CollectionBindingRow {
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

/** A bound count field taken from a real factory count step. */
export interface CollectionCountSpec {
	prop: string;
	port: string;
	factory: string;
	step: string;
}

/** A filter control above the list, bound to a real factory step input. */
export interface CollectionFilterSpec {
	prop: string;
	label: string;
	port: string;
	factory: string;
	step: string;
}

/** The single per-row action stamped once inside the keyed each block. */
export interface CollectionActionSpec {
	prop: string;
	port: string;
	factory: string;
	step: string;
	apiRequest: string;
	component?: string;
}

export interface CollectionRouteSpec {
	prop: string;
	label: string;
	selector: string;
	route: string;
	component: string;
}

/** A local UI control or status field (view switch, calendar nav, loading/error) bound to ui-local. */
export interface CollectionLocalControlSpec {
	kind?: 'action' | 'field';
	prop: string;
	label: string;
	selector: string;
	port: string;
	step: string;
}

/**
 * One list page's collection contract. `replace` drops every non-route sample
 * row for the component; `merge` drops only `drop` matches (detail pages that
 * also own a list). Pending steps (absent from factory.json) retain through
 * resolveOwner's missing-step path, proved by the typed catalogue request.
 */
export interface CollectionSpec {
	name: string;
	component: string;
	mode: 'replace' | 'merge';
	prop: string;
	label: string;
	selector: string;
	port: string;
	factory: string;
	step: string;
	apiRequest: string;
	key: string;
	count?: CollectionCountSpec;
	filters?: CollectionFilterSpec[];
	localControls?: CollectionLocalControlSpec[];
	rowAction?: CollectionActionSpec;
	rowRoute?: CollectionRouteSpec;
	drop?: RegExp[];
}

/** One inventory item (kind/selector/label) as the wiring plan carries it. */
export interface CollectionInventoryItem {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
}
