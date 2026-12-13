/** One composition page: the 12 content-only built pages. */
export type HubPageId =
	| 'home'
	| 'agents'
	| 'needsYouAnswer'
	| 'plans'
	| 'projects'
	| 'reminders'
	| 'scheduled'
	| 'settings'
	| 'taskDetail'
	| 'tasks'
	| 'projectDetail'
	| 'vault';

/** One page route pattern derived from the exported command bindings. */
export interface HubPageRoute {
	page: HubPageId;
	/** Route pattern from a plan `route` binding, for example `/tasks/:id`. */
	route: string;
	/** Primary shell destination that stays active on this page. */
	nav: HubPageId;
}

/** One exact command binding row exported in the binding manifest. */
export interface HubWiringBinding {
	kind: string;
	prop: string;
	route?: string;
	selector?: string;
	label?: string;
	component?: string;
	factory?: string;
	step?: string;
	port?: string;
	apiRequest?: string;
	module?: string;
	moduleSha256?: string | null;
	definitionSha256?: string | null;
}

/** The plan fields the route derivation reads from a binding manifest plan. */
export interface HubWiringPlan {
	target: string;
	bindings: HubWiringBinding[];
}

/** Provenance and exact binding rows for one source command plan. */
export interface HubCommandBindingPlan extends HubWiringPlan {
	plan: string;
	sourcePath: string;
	sha256: string;
	version?: number;
	model?: string;
}

/** A source binding omitted from the manifest, with the check that failed. */
export interface HubExcludedBinding {
	plan: string;
	index: number;
	binding: HubWiringBinding;
	reason: string;
}

/** The durable manifest of exported command bindings and their provenance. */
export interface HubCommandBindingsManifest {
	version: number;
	bindingCount: number;
	excluded: HubExcludedBinding[];
	plans: HubCommandBindingPlan[];
}
