import { version } from '$app/environment';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../../configs/development-tooling/hubEnvConfig';
import {
	getProjectPlatform,
	matchesProject,
	listProjectPlatforms
} from '../../../../../lib/factories/PlatformsServerFactory';
import {
	platformsActor,
	platformsReplies
} from '../../../../../lib/factories/PlatformsServerFactory.access';
import type {
	PlatformsQueryInput,
	PlatformsServerErrorCode,
	PlatformsServerResult
} from '../../../../../lib/factories/PlatformsServerFactory.types';
import type {
	HubApiFactoryEvent,
	HubApiFactoryOperation
} from '../../../../../lib/factories/hubApiFactoryDispatch.types';
import { overviewSessions } from '../../../tracker-overview/trackerOverviewPolicy';
import { createPlatformReleasesStore } from '../apps/platformReleasesStore';
import { resolveOwnerProject } from '../ownerProjectScope';
import { servePlatformRelease } from './servePlatformsRelease';
import type { PlatformsRouteAction, PlatformsServerDeps } from './servePlatforms.types';

const { json, refuse } = platformsReplies;

const PLATFORMS_STATUS_BY_CODE: Record<PlatformsServerErrorCode, number> = {
	PROJECT_NOT_FOUND: 404,
	PROJECT_COMMIT_MISMATCH: 409
};

const PLATFORMS_OP_MAP: Record<string, PlatformsRouteAction> = {
	default: 'list',
	'platforms-list': 'list',
	'platforms-detail': 'detail',
	'platforms-release': 'release'
};

const platformsErrorResponse = (r: Extract<PlatformsServerResult<unknown>, { ok: false }>) =>
	json({ error: r.code, message: r.message }, PLATFORMS_STATUS_BY_CODE[r.code]);

function readExpectedCommit(url: URL): string | null | Response {
	const commits = url.searchParams.getAll('commit');
	if (commits.length > 1) return refuse('input');
	return commits[0]?.trim() || null;
}

const trimParam = (params: Record<string, string | undefined> | undefined, key: string) =>
	params?.[key]?.trim() ?? '';

function checkPlatformsRequest(
	request: Request,
	action: PlatformsRouteAction,
	params?: Record<string, string | undefined>
): { projectId: string; platformId?: string; expectedCommit: string | null } | Response {
	if (request.method !== 'GET') return refuse('method');
	const projectId = trimParam(params, 'project');
	if (!projectId) return refuse('hidden');
	const expectedCommit = readExpectedCommit(new URL(request.url));
	if (expectedCommit instanceof Response) return expectedCommit;
	if (action !== 'detail') return { projectId, expectedCommit };
	const platformId = trimParam(params, 'platform');
	return platformId ? { projectId, platformId, expectedCommit } : refuse('hidden');
}

async function runPlatformsQuery(
	action: 'list' | 'detail',
	target: { projectId: string; platformId?: string; expectedCommit: string | null },
	trusted: {
		projectId: string;
		revision: string;
		appProject: PlatformsQueryInput['releaseSource'];
	},
	releaseStore?: PlatformsServerDeps['releaseStore']
): Promise<Response> {
	const releases = releaseStore ? await releaseStore.listReleases(trusted.projectId) : undefined;
	const input: PlatformsQueryInput = {
		projectId: trusted.projectId,
		revision: trusted.revision,
		expectedCommit: target.expectedCommit,
		releaseSource: trusted.appProject,
		...(releases?.length ? { releases } : {})
	};
	if (!(await matchesProject(input, target.projectId))) {
		return refuse('mismatch');
	}
	const result =
		action === 'detail'
			? getProjectPlatform(input, target.platformId!)
			: listProjectPlatforms(input);
	return result.ok ? json(result.data) : platformsErrorResponse(result);
}

/** Serves PlatformsServerFactory routes with private-no-store and 404 owner masking. */
export async function servePlatformsServer(
	request: Request,
	action: PlatformsRouteAction,
	deps: PlatformsServerDeps,
	params?: Record<string, string | undefined>
): Promise<Response> {
	if (action === 'release') return servePlatformRelease(request, deps, params);
	try {
		const actor = await platformsActor(request, deps);
		if (!actor) return refuse('hidden');
		const target = checkPlatformsRequest(request, action, params);
		if (target instanceof Response) return target;
		if (!deps.resolveProject) return refuse('unavailable');
		const trusted = await deps.resolveProject(target.projectId);
		if (!trusted || trusted.ownerId !== actor.actorId) return refuse('hidden');
		return await runPlatformsQuery(action, target, trusted, deps.releaseStore);
	} catch {
		return refuse('unavailable');
	}
}

/** Dispatches a registered Hub factory operation backed by ownerProjectScope. */
export function handlePlatformsOperation(
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	const action = PLATFORMS_OP_MAP[operation];
	if (!action) return Promise.resolve(new Response(null, { status: 404 }));
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() ?? '';
	if (!ownerId) return Promise.resolve(refuse('hidden'));
	const bucket = config.CACHE;
	const now = Date.now();
	const resolveProject = bucket
		? (projectId: string) =>
				resolveOwnerProject(projectId, {
					bucket,
					ownerId,
					config,
					hubVersion: version,
					now
				})
		: null;
	const releaseStore = bucket ? createPlatformReleasesStore(bucket, ownerId) : null;
	return servePlatformsServer(
		event.request,
		action,
		{ ownerId, sessions: overviewSessions(config), resolveProject, releaseStore },
		event.params
	);
}
