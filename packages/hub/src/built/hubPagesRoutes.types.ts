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

/** One page route pattern derived from the ui-wiring command plans. */
export interface HubPageRoute {
	page: HubPageId;
	/** Route pattern from a plan `route` binding, for example `/tasks/:id`. */
	route: string;
	/** Primary shell destination that stays active on this page. */
	nav: HubPageId;
}

/** The binding fields the route derivation reads from a ui-wiring plan. */
export interface HubWiringBinding {
	kind: string;
	prop: string;
	route?: string;
}

/** The plan fields the route derivation reads from a ui-wiring file. */
export interface HubWiringPlan {
	target: string;
	bindings: HubWiringBinding[];
}
