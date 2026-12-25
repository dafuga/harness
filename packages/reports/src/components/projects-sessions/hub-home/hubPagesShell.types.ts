// @harness-uid u_uuczzcxtxa
/** Every Hub Pages destination. Work and Personal are never pages: they are a scope. */
export type HubPageId =
	| 'home'
	| 'tasks'
	| 'projects'
	| 'agents'
	| 'computers'
	| 'browsers'
	| 'reminders'
	| 'scheduled'
	| 'plans'
	| 'vault'
	| 'settings';

/** Global alerts always count both Work and Personal, whatever scope the page shows. */
export interface HubGlobalAlerts {
	overloaded: number;
	needsYou: number;
	remindersDue: number;
	vaultPending?: number;
}

/** One Home summary tile, split by area so the tile can follow the scope. */
export interface HubDashboardTile {
	id: string;
	label: string;
	work: number;
	personal: number;
}

export interface HubPageLink {
	id: HubPageId;
	label: string;
}
