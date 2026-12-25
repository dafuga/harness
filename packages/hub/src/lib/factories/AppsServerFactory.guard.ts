import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { nativePreviewGrant } from '../../routes/api/projects/[project]/projectPreviewOrigin';
import { z } from 'zod';
import { AppsFactoryError, prepareViewerTarget } from './AppsFactory';
import type {
	AppsProjectRecord,
	AppsServerErrorCode,
	AppsServerResult
} from './AppsServerFactory.types';
import type { AppsRouteAction, AppsServerDeps } from './AppsServerFactory.serve.types';
import type { AppsActionBody, AppsBuildOpenBody } from './AppsServerFactory.guard.types';

const { json } = respond({ refusals: {} });
const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});

export const APPS_STATUS_BY_CODE: Record<AppsServerErrorCode, number> = {
	PROJECT_NOT_FOUND: 404,
	PRODUCTION_APPROVAL_REQUIRED: 403,
	REVISION_CONFLICT: 409,
	NEW_VERSION_DOES_NOT_START: 422,
	BUILD_NOT_FOUND: 404,
	BUILD_UNAVAILABLE: 409,
	ENVIRONMENT_ASLEEP: 409,
	APP_NOT_SHOWN_IN_HUB: 403,
	NOT_LIVE: 409
};

const actionBodySchema = z.strictObject({
	versionToRelease: z.string().trim().min(1).max(64),
	expectedRevision: z.string().trim().min(1).max(64),
	idempotencyKey: z.string().trim().min(8).max(128).optional()
});

const buildOpenBodySchema = z.strictObject({
	expectedRevision: z.string().trim().min(1).max(64),
	idempotencyKey: z.string().trim().min(8).max(128).optional()
});

export type { AppsActionBody, AppsBuildOpenBody };

export const appsJson = (body: unknown, status = 200) => json(body, status);

export const appsErrorResponse = (r: Extract<AppsServerResult<unknown>, { ok: false }>) =>
	appsJson(
		{
			error: r.code,
			message: r.message,
			...(r.outcome ? { outcome: r.outcome } : {}),
			...(r.nearestOpenableVersion !== undefined
				? { nearestOpenableVersion: r.nearestOpenableVersion }
				: {}),
			...(r.code === 'APP_NOT_SHOWN_IN_HUB'
				? { openInSecureBrowser: true, recoveryAction: 'open-secure-browser' }
				: {})
		},
		APPS_STATUS_BY_CODE[r.code]
	);

export async function appsActor(request: Request, deps: AppsServerDeps) {
	const ownerId = deps.ownerId?.trim();
	if (!ownerId) return null;
	const session = await deps.sessions?.resolve(request);
	const decision = access(session, ownerId);
	if (!session || !decision.allowed) return null;
	return { actorId: decision.actorId, native: nativePreviewGrant(request, session) };
}

function checkMutationRequest(
	request: Request,
	projectId: string,
	params?: Record<string, string | undefined>
): { projectId: string; env: string } | Response {
	const envName = params?.env?.trim() ?? '';
	if (!envName) return appsJson({ error: 'not-found' }, 404);
	if (request.method !== 'POST') return appsJson({ error: 'method-denied' }, 405);
	if (request.headers.get('origin') !== new URL(request.url).origin) {
		return appsJson({ error: 'origin-denied' }, 403);
	}
	return { projectId, env: envName };
}

function checkBuildOpenRequest(
	request: Request,
	projectId: string,
	params?: Record<string, string | undefined>,
	native = false
): { projectId: string; version: string } | Response {
	const version = params?.version?.trim() ?? '';
	if (!version) return appsJson({ error: 'not-found' }, 404);
	if (request.method !== 'POST') return appsJson({ error: 'method-denied' }, 405);
	if (!native && request.headers.get('origin') !== new URL(request.url).origin) {
		return appsJson({ error: 'origin-denied' }, 403);
	}
	return { projectId, version };
}

export function checkAppsRequest(
	request: Request,
	action: AppsRouteAction,
	params?: Record<string, string | undefined>,
	native = false
): { projectId: string; env?: string; version?: string } | Response {
	const projectId = params?.project?.trim() ?? '';
	if (!projectId) return appsJson({ error: 'not-found' }, 404);
	if (action === 'list' || action === 'builds') {
		return request.method === 'GET' ? { projectId } : appsJson({ error: 'method-denied' }, 405);
	}
	if (action === 'build-open') return checkBuildOpenRequest(request, projectId, params, native);
	return checkMutationRequest(request, projectId, params);
}

export function checkOpenableViewer(
	project: AppsProjectRecord,
	envName: string,
	expectedRevision: string
): Response | null {
	try {
		prepareViewerTarget({
			project: {
				id: project.id,
				name: project.name,
				authorized: true,
				shownInHub: project.shownInHub,
				allowedHosts: project.allowedHosts
			},
			environments: project.environments.map((entry) => ({
				id: entry.environment,
				version: entry.version,
				revision: project.revision,
				address: entry.address,
				health: entry.health,
				live: entry.live,
				asleep: entry.asleep,
				secureBrowser: entry.secureBrowser
			})),
			chosenEnvironment: envName,
			expectedRevision
		});
		return null;
	} catch (err) {
		if (!(err instanceof AppsFactoryError)) throw err;
		const code = err.code === 'UNAUTHORIZED_ACCESS' ? 'PROJECT_NOT_FOUND' : err.code;
		const openInSecureBrowser = code === 'APP_NOT_SHOWN_IN_HUB';
		let recoveryAction = 'unavailable';
		if (code === 'ENVIRONMENT_ASLEEP') recoveryAction = 'offer-start';
		else if (openInSecureBrowser) recoveryAction = 'open-secure-browser';
		return appsJson(
			{ error: code, message: err.message, openInSecureBrowser, recoveryAction },
			APPS_STATUS_BY_CODE[code]
		);
	}
}

export async function readAppsActionBody(request: Request): Promise<AppsActionBody | null> {
	try {
		const parsed = actionBodySchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export async function readAppsBuildOpenBody(request: Request): Promise<AppsBuildOpenBody | null> {
	try {
		const parsed = buildOpenBodySchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
