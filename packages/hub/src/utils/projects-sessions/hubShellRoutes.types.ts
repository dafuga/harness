/** One plain-route destination in the Hub shell navigation, in wiring order. */
export interface HubShellNavItem {
	id: HubNavId;
	label: string;
	href: string;
}

/** Every primary Hub shell destination. Detail pages keep their parent active. */
export type HubNavId =
	| 'home'
	| 'tasks'
	| 'reminders'
	| 'agents'
	| 'projects'
	| 'scheduled'
	| 'plans'
	| 'settings'
	| 'vault';

/** The shell scope toggle shows exactly one of Work or Personal. */
export type HubShellScopeSelection = 'work' | 'personal';

/** How a shell field load stands: still loading, loaded, or failed. */
export type HubShellLoadState = 'loading' | 'loaded' | 'error';

/** Inputs for resolving which shell scope may be shown. */
export interface HubShellScopeRequest {
	requested: HubShellScopeSelection;
	loadState: HubShellLoadState;
	authorized: boolean;
	previous: HubShellScopeSelection;
}
