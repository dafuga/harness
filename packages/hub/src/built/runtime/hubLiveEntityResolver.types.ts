import type { ProjectSummary } from 'collaboration';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type { BrowserApi } from '../../utils/browserApi';
import type { HubLiveState } from './hubLiveAdapter.types';

export type { BrowserApi, HomeBoardCard, HubLiveState, ProjectSummary };

/**
 * One project entity for the ProjectDetail read-apps step, built only from
 * an actual project-parts summary id and the list it arrived in. `app` and
 * `platform` ride along only when the sending client record carried them;
 * the step itself groups by id prefix when they are absent.
 */
export interface HubProjectEntity {
	id: string;
	kind: 'page' | 'component';
	app?: string;
	platform?: string;
}

/**
 * Inputs the TaskDetail steps actually read, derived from the signed-in
 * home board card whose row itemId matches the route task id. String
 * fields are present only when the live row carried them as strings.
 */
export interface HubTaskDetailEntityInput {
	cards: readonly HomeBoardCard[];
	selectedItemId: string;
	authorized: true;
	project?: string;
	state?: string;
	rowStatus?: string;
	startedAt?: string;
	now?: unknown;
}

/**
 * Inputs the ProjectDetail steps actually read. `authorized` and
 * `canOpenProject` are set only when an actual project record for this id
 * is present in the live records; `entities` only from actual part lists.
 */
export interface HubProjectDetailEntityInput {
	projectId: string;
	entities?: readonly HubProjectEntity[];
	authorized?: true;
	canOpenProject?: true;
}

/** Dependencies for fetching project entities through the existing clients. */
export interface HubProjectEntitiesDeps {
	api: BrowserApi;
	projectId: string;
	/** Caller-pinned commit for the parts reads; never invented here. */
	commit?: string;
}

/** Authorized project read plus part entities when a pinned commit was given. */
export interface HubProjectEntitiesResult extends HubProjectDetailEntityInput {
	project: ProjectSummary;
	authorized: true;
	canOpenProject: true;
}

export type HubLiveEntityErrorCode =
	| 'PROJECT_ID_REQUIRED'
	| 'PROJECT_NOT_AUTHORIZED'
	| 'ENTITY_NOT_FOUND';

export type HubLiveEntityOverlay = Readonly<Record<string, unknown>>;
