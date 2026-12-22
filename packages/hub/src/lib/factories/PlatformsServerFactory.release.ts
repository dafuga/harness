import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { isPlatformId } from './PlatformsServerFactory';
import type { PlatformId } from './PlatformsServerFactory.types';
import {
	platformReleaseInputSchema,
	toPublicPlatformRelease
} from './PlatformsServerFactory.releaseStore';
import type {
	PlatformReleaseInput,
	PlatformReleasesStore,
	RecordPlatformReleaseResult,
	StoredPlatformRelease
} from './PlatformsServerFactory.releaseStore.types';
import { nativePreviewGrant } from '../../routes/api/projects/[project]/projectPreviewOrigin';
import type { PlatformsServerDeps } from './PlatformsServerFactory.serve.types';

const { json } = respond({ refusals: {} });
const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});

const once = applyChangeOnce({ revision: 'none', journalPrefix: '', fence: false });

const releaseJson = (body: unknown, status = 200) => json(body, status);

async function resolveActor(request: Request, deps: PlatformsServerDeps) {
	const ownerId = deps.ownerId?.trim();
	if (!ownerId) return null;
	const session = await deps.sessions?.resolve(request);
	const actor = session && { ...session, actor: { id: session.actor.id?.trim() ?? '' } };
	const decision = access(actor, ownerId);
	if (!session || !decision.allowed) return null;
	return { actorId: decision.actorId, native: nativePreviewGrant(request, session) };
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

/** @pure What makes two reports the same release. */
const releaseFields = (record: StoredPlatformRelease): string =>
	JSON.stringify([
		record.version,
		record.build,
		Date.parse(record.recordedAt),
		record.status,
		Boolean(record.appStoreUnavailable)
	]);

/** @pure The latest report wins; the same report and an older one write nothing. */
const nextRelease = (current: StoredPlatformRelease | null, incoming: StoredPlatformRelease) => {
	if (current && releaseFields(current) === releaseFields(incoming))
		return { ok: false, why: 'replayed' } as const;
	if (current && Date.parse(incoming.recordedAt) < Date.parse(current.recordedAt))
		return { ok: false, why: 'older' } as const;
	return { ok: true, state: incoming, answer: incoming } as const;
};

/** One release record per platform, changed once for each report. */
async function recordPlatformRelease(
	store: PlatformReleasesStore,
	report: { projectId: string; platform: PlatformId; release: PlatformReleaseInput }
): Promise<RecordPlatformReleaseResult> {
	const incoming = store.draftRelease(report);
	const existing = await store.getRelease(incoming.projectId, incoming.platform);
	const key = incoming.idempotencyKey ?? '';
	const result = once(
		{ id: key, hash: releaseFields(incoming), payload: incoming },
		{
			find: () =>
				key && existing?.idempotencyKey === key
					? { hash: releaseFields(existing), answer: existing }
					: undefined,
			read: () => ({ state: existing, revision: 0 }),
			write: () => ({ revision: 0 })
		},
		nextRelease
	);
	if (result.applied) {
		await store.putRelease(incoming);
		return { ok: true, record: incoming, applied: true, replayed: false };
	}
	if (result.reason === 'unconfirmed') throw result.cause;
	if (!existing) throw new Error('Release was not recorded.');
	if (result.reason === 'id-reused') return { ok: false, code: 'idempotency-conflict', existing };
	const older = result.reason === 'refused' && result.why === 'older';
	return { ok: true, record: existing, applied: false, replayed: !older };
}

async function persistRelease(
	request: Request,
	projectId: string,
	platform: PlatformId,
	releaseStore: NonNullable<PlatformsServerDeps['releaseStore']>
): Promise<Response> {
	const body = await readReleaseBody(request);
	if (!body) return releaseJson({ error: 'invalid-input' }, 400);
	const stored = await recordPlatformRelease(releaseStore, { projectId, platform, release: body });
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
