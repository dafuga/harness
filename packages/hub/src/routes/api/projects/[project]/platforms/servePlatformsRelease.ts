import { isPlatformId } from '../../../../../lib/factories/PlatformsServerFactory';
import type { PlatformId } from '../../../../../lib/factories/PlatformsServerFactory.types';
import { platformReleaseInputSchema, toPublicPlatformRelease } from '../apps/platformReleasesStore';
import type { PlatformReleaseInput } from '../apps/platformReleasesStore.types';
import { nativePreviewGrant } from '../projectPreviewOrigin';
import type { PlatformsServerDeps } from './servePlatforms.types';

const RELEASE_HEADERS = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff'
};

const releaseJson = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: RELEASE_HEADERS });

const ownerMatches = (actorId: string, ownerId?: string) =>
	ownerId === undefined || actorId === ownerId.trim();

const sessionAllowed = (session: { kind: string; resource?: string }) =>
	session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects');

async function resolveActor(request: Request, deps: PlatformsServerDeps) {
	if (deps.ownerId !== undefined && !deps.ownerId.trim()) return null;
	const session = await deps.sessions?.resolve(request);
	const actorId = session?.actor.id?.trim();
	if (!session || !actorId || !sessionAllowed(session) || !ownerMatches(actorId, deps.ownerId)) {
		return null;
	}
	return { actorId, native: nativePreviewGrant(request, session) };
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
	if (request.method !== 'POST') return releaseJson({ error: 'method-denied' }, 405);
	if (!sameOriginAllowed(request, native)) return releaseJson({ error: 'origin-denied' }, 403);
	return parseReleaseTarget(params) ?? releaseJson({ error: 'not-found' }, 404);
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
	if (!body) return releaseJson({ error: 'invalid-input' }, 400);
	const stored = await releaseStore.recordRelease({ projectId, platform, release: body });
	if (!stored.ok) return releaseJson({ error: stored.code }, 409);
	return releaseJson(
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
		return releaseJson({ error: 'unavailable' }, 503);
	}
	const trusted = await deps.resolveProject(target.projectId);
	if (!trusted || trusted.ownerId !== actorId) return releaseJson({ error: 'not-found' }, 404);
	if (trusted.projectId !== target.projectId) {
		return releaseJson({ error: 'PROJECT_COMMIT_MISMATCH' }, 409);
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
		if (!actor) return releaseJson({ error: 'not-found' }, 404);
		const target = checkReleaseRequest(request, actor.native, params);
		if (target instanceof Response) return target;
		const project = await authorizeReleaseProject(target, actor.actorId, deps);
		if (project instanceof Response) return project;
		return await persistRelease(request, project.projectId, target.platform, deps.releaseStore!);
	} catch {
		return releaseJson({ error: 'unavailable' }, 503);
	}
}
