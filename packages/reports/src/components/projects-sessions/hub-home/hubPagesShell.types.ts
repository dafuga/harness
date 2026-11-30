// @harness-uid u_uuczzcxtxa
import type { HubArea } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
import type { HomeView } from './hubHomeView.types';
import type { PersonalWorkspaceActions } from './hubPersonalWorkspace.types';
import type { HubReplyTask } from './hubReplyTasks.types';

/** What Home draws for the signed-in workspace: reply tasks, computers and quota. */
export interface HubDashboardWorkspace {
	view: HomeView;
	pairs: readonly { task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea }[];
	actions: Pick<PersonalWorkspaceActions, 'sendDraft' | 'editDraft' | 'discardDraft'>;
	onOpenTasks: () => void;
	onOpenChat: (agentId: string) => void;
}

/** Every Hub Pages destination. Work and Personal are never pages: they are a scope. */
export type HubPageId =
	| 'home'
	| 'tasks'
	| 'reminders'
	| 'lists'
	| 'agents'
	| 'projects'
	| 'scheduled'
	| 'plans'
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
