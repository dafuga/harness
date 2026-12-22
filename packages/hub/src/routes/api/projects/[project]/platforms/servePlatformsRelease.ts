import { isPlatformId } from '../../../../../lib/factories/PlatformsServerFactory';
import {
	platformsActor,
	platformsReplies
} from '../../../../../lib/factories/PlatformsServerFactory.access';
import type { PlatformId } from '../../../../../lib/factories/PlatformsServerFactory.types';
import { platformReleaseInputSchema, toPublicPlatformRelease } from '../apps/platformReleasesStore';
import type { PlatformReleaseInput } from '../apps/platformReleasesStore.types';
import { nativePreviewGrant } from '../projectPreviewOrigin';
import type { PlatformsServerDeps } from './servePlatforms.types';

const { json, refuse } = platformsReplies;

async function resolveActor(request: Request, deps: PlatformsServerDeps) {
	const actor = await platformsActor(request, deps);
	return actor && { actorId: actor.actorId, native: nativePreviewGrant(request, actor.session) };
}

function sameOriginAllowed(request: Request, native: boolean): boolean {
	return native || request.headers.get('origin') === new URL(request.url).origin;
}

function parseReleaseTarget(
	params?: Record<string, string | undefined>
): { projectId: string; platform: PlatformId } | null {
	const projectId = params?.project?.trim() ?? '';
	const rawPlatform = params?.platform?.trim().toLowerCase() ?? '';
	return projectId && isPlatformId(rawPlatform) ? { projectId, platform: rawPlatform } : null;
}

function checkReleaseRequest(
	request: Request,
	native: boolean,
	params?: Record<string, string | undefined>
): { projectId: string; platform: PlatformId } | Response {
	if (request.method !== 'POST') return refuse('method');
	if (!sameOriginAllowed(request, native)) return refuse('origin');
	return parseReleaseTarget(params) ?? refuse('hidden');
}

async function readReleaseBody(request: Request): Promise<PlatformReleaseInput | null> {
	try {
		const parsed = platformReleaseInputSchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

async function persistRelease(
	request: Request,
	projectId: string,
	platform: PlatformId,
	releaseStore: NonNullable<PlatformsServerDeps['releaseStore']>
): Promise<Response> {
	const body = await readReleaseBody(request);
	if (!body) return refuse('input');
	const stored = await releaseStore.recordRelease({ projectId, platform, release: body });
	if (!stored.ok) return json({ error: stored.code }, 409);
	return json(
		{
			projectId,
			release: toPublicPlatformRelease(stored.record),
			applied: stored.applied,
			replayed: stored.replayed
		},
		stored.applied ? 201 : 200
	);
}

async function authorizeReleaseProject(
	target: { projectId: string; platform: PlatformId },
	actorId: string,
	deps: PlatformsServerDeps
): Promise<{ projectId: string } | Response> {
	if (!deps.resolveProject || !deps.releaseStore) {
		return refuse('unavailable');
	}
	const trusted = await deps.resolveProject(target.projectId);
	if (!trusted || trusted.ownerId !== actorId) return refuse('hidden');
	if (trusted.projectId !== target.projectId) {
		return refuse('mismatch');
	}
	return { projectId: trusted.projectId };
}

/** Serves owner-authenticated POST /api/projects/[project]/platforms/[platform]/release. */
export async function servePlatformRelease(
	request: Request,
	deps: PlatformsServerDeps,
	params?: Record<string, string | undefined>
): Promise<Response> {
	try {
		const actor = await resolveActor(request, deps);
		if (!actor) return refuse('hidden');
		const target = checkReleaseRequest(request, actor.native, params);
		if (target instanceof Response) return target;
		const project = await authorizeReleaseProject(target, actor.actorId, deps);
		if (project instanceof Response) return project;
		return await persistRelease(request, project.projectId, target.platform, deps.releaseStore!);
	} catch {
		return refuse('unavailable');
	}
}
