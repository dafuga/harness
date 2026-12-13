import { readPartsList } from '../../components/projects-sessions/hubProjectPartsClient';
import { browserProjects } from '../../routes/browserProjects';
import type {
	HomeBoardCard,
	HubLiveEntityErrorCode,
	HubLiveEntityOverlay,
	HubLiveState,
	HubProjectDetailEntityInput,
	HubProjectEntitiesDeps,
	HubProjectEntitiesResult,
	HubProjectEntity,
	HubTaskDetailEntityInput,
	ProjectSummary
} from './hubLiveEntityResolver.types';

/**
 * Entity resolver for Hub live gaps G4/G5 (apilive.progress). Detail inputs
 * come only from records existing signed-in clients already read (home
 * board cards, project summaries, part lists); missing entities fail
 * closed and a pinned commit is never invented for parts reads.
 */
export class HubLiveEntityError extends Error {
	readonly code: HubLiveEntityErrorCode;
	constructor(code: HubLiveEntityErrorCode, message: string) {
		super(message);
		this.name = 'HubLiveEntityError';
		this.code = code;
	}
}
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value : undefined;
}
/** The ready shape the existing tracker-overview client accepts. */
export function isReadyOverviewSnapshot(value: unknown): boolean {
	return (
		isRecord(value) &&
		value.status === 'ready' &&
		Array.isArray(value.projects) &&
		Array.isArray(value.machines) &&
		typeof value.liveSessions === 'number'
	);
}
/** Route-param entity ids from a pathname such as /tasks/:id or /projects/:id. */
export function hubRouteEntityIds(pathname: unknown): {
	taskId?: string;
	projectId?: string;
} {
	const path = nonEmptyString(pathname)?.split(/[?#]/)[0] ?? '';
	const task = /^\/tasks\/([^/]+)\/?$/.exec(path);
	const project = /^\/projects\/([^/]+)\/?$/.exec(path);
	const decode = (raw: string): string | undefined => {
		try {
			return nonEmptyString(decodeURIComponent(raw));
		} catch {
			return undefined;
		}
	};
	return {
		...(task?.[1] && decode(task[1]) ? { taskId: decode(task[1]) } : {}),
		...(project?.[1] && decode(project[1]) ? { projectId: decode(project[1]) } : {})
	};
}
function liveRecords(state: HubLiveState | undefined): unknown[] {
	if (!state) return [];
	return [...(state.records ?? []), ...Object.values(state.byEndpoint ?? {})];
}
function boardCardsOf(record: unknown): HomeBoardCard[] | undefined {
	if (!isRecord(record)) return undefined;
	const snapshot = isRecord(record.snapshot) ? record.snapshot : record;
	const live = isRecord(snapshot.liveOverview) ? snapshot.liveOverview : undefined;
	const board = live && isRecord(live.board) ? live.board : undefined;
	if (!board || !Array.isArray(board.cards)) return undefined;
	return board.cards.filter(
		(card): card is HomeBoardCard =>
			isRecord(card) && isRecord(card.row) && typeof card.row.itemId === 'string'
	);
}

/**
 * Task detail input from the signed-in home board card whose row itemId
 * is the route task id; undefined unless a live record carries that card.
 */
export function hubTaskDetailInput(
	state: HubLiveState | undefined
): HubTaskDetailEntityInput | undefined {
	const values = state?.values ?? {};
	const route = hubRouteEntityIds(values.pathname);
	const candidates: unknown[] = [values.selectedItemId, values.taskId, route.taskId];
	const selectedItemId = candidates.find((value): value is string => {
		return nonEmptyString(value) !== undefined;
	});
	if (!selectedItemId) return undefined;
	for (const record of liveRecords(state)) {
		const cards = boardCardsOf(record);
		if (!cards) continue;
		const card = cards.find((entry) => entry.row.itemId === selectedItemId);
		if (!card) continue;
		const input: Record<string, unknown> = { cards, selectedItemId, authorized: true };
		const row = card.row;
		const fields: [string, unknown][] = [
			['project', card.project],
			['state', row.state],
			['rowStatus', row.status],
			['startedAt', row.startedAt]
		];
		for (const [key, value] of fields) if (typeof value === 'string') input[key] = value;
		if (values.now !== undefined) input.now = values.now;
		return input as unknown as HubTaskDetailEntityInput;
	}
	return undefined;
}
function projectRecordFor(
	state: HubLiveState | undefined,
	projectId: string
): ProjectSummary | undefined {
	const candidates: unknown[] = [
		...liveRecords(state),
		...(state?.values?.project ? [state.values.project] : [])
	];
	for (const candidate of candidates) {
		if (!isRecord(candidate) || candidate.id !== projectId) continue;
		// browserProjects.get returns a ProjectSummary; require its repository
		// identity so a same-id board or plan record never grants access.
		if (isRecord(candidate.sourceRepository) && typeof candidate.name === 'string') {
			return candidate as unknown as ProjectSummary;
		}
	}
	return undefined;
}

function projectEntityOf(entry: unknown): HubProjectEntity | undefined {
	if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id) return undefined;
	if (entry.kind !== 'page' && entry.kind !== 'component') return undefined;
	const entity: HubProjectEntity = { id: entry.id, kind: entry.kind };
	for (const key of ['app', 'platform'] as const) {
		if (typeof entry[key] === 'string') entity[key] = entry[key];
	}
	return entity;
}

function validatedEntities(value: unknown): HubProjectEntity[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const entities = value.flatMap((entry) => {
		const entity = projectEntityOf(entry);
		return entity ? [entity] : [];
	});
	return entities.length ? entities : undefined;
}

/**
 * Project detail input: projectId from the route or host values, entities
 * only from host-supplied actual part lists, and authorized/canOpenProject
 * only when an actual project summary for this id is in the live records.
 */
export function hubProjectDetailInput(
	state: HubLiveState | undefined
): HubProjectDetailEntityInput | undefined {
	const values = state?.values ?? {};
	const route = hubRouteEntityIds(values.pathname);
	const projectId = nonEmptyString(values.projectId) ?? route.projectId;
	if (!projectId) return undefined;
	const entities = validatedEntities(values.entities);
	const project = projectRecordFor(state, projectId);
	if (!entities && !project) return { projectId };
	return {
		projectId,
		...(entities ? { entities } : {}),
		...(project ? { authorized: true as const, canOpenProject: true as const } : {})
	};
}

/** Overlay merging task and project entity inputs into the live step-input bag. */
export function hubLiveEntityOverlay(state: HubLiveState | undefined): HubLiveEntityOverlay {
	const task = hubTaskDetailInput(state);
	const project = hubProjectDetailInput(state);
	return { ...(task ?? {}), ...(project ?? {}) };
}

/**
 * Fetch project detail inputs through the existing signed-in clients:
 * browserProjects.get proves membership server-side, then (only with a
 * caller-pinned commit) the parts lists supply page/component entities.
 */
export async function fetchHubProjectEntities(
	deps: HubProjectEntitiesDeps
): Promise<HubProjectEntitiesResult> {
	const projectId = deps.projectId.trim();
	if (!projectId) {
		throw new HubLiveEntityError('PROJECT_ID_REQUIRED', 'projectId is required');
	}
	const project = await browserProjects(deps.api).get(projectId);
	if (!project || project.id !== projectId) {
		throw new HubLiveEntityError(
			'PROJECT_NOT_AUTHORIZED',
			`project ${projectId} was not returned for this account`
		);
	}
	const commit = deps.commit?.trim() ? deps.commit : undefined;
	if (!commit) {
		return { projectId, project, authorized: true, canOpenProject: true };
	}
	const [pages, components] = await Promise.all([
		readPartsList(deps.api, projectId, 'pages', commit),
		readPartsList(deps.api, projectId, 'components', commit)
	]);
	const entities: HubProjectEntity[] = [
		...pages
			.filter((page) => typeof page?.id === 'string' && page.id)
			.map((page) => ({ id: page.id, kind: 'page' as const })),
		...components
			.filter((component) => typeof component?.id === 'string' && component.id)
			.map((component) => ({ id: component.id, kind: 'component' as const }))
	];
	return { projectId, project, authorized: true, canOpenProject: true, entities };
}
