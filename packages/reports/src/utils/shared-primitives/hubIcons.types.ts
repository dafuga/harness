// @harness-uid u_ot3pysc43q
export type HubSidebarIconName =
	| 'home'
	| 'tasks'
	| 'reminders'
	| 'agents'
	| 'projects'
	| 'scheduled'
	| 'plans'
	| 'settings';

export type HubIconName =
	| HubSidebarIconName
	| 'more'
	| 'laptop'
	| 'bell'
	| 'login'
	| 'check'
	| 'clock'
	| 'plus'
	| 'close'
	| 'search'
	| 'chevron-right'
	| 'chevron-down'
	| 'shield'
	| 'user';

export type HubIconShape =
	| { tag: 'path'; d: string }
	| { tag: 'rect'; x: string; y: string; width: string; height: string; rx?: string }
	| { tag: 'circle'; cx: string; cy: string; r: string; className?: string };

export interface HubIconDef {
	viewBox: string;
	shapes: readonly HubIconShape[];
}

export interface HubIconMatchInput {
	name?: string;
	mark?: string;
	by?: string;
}
