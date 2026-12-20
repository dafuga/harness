import { z } from 'zod';
import { AppsFactoryError, prepareViewerTarget } from '../../../../../lib/factories/AppsFactory';
import type {
	AppsProjectRecord,
	AppsServerErrorCode,
	AppsServerResult
} from '../../../../../lib/factories/AppsServerFactory.types';
import type { AppsRouteAction, AppsServerDeps } from './serveApps.types';
import type { AppsActionBody } from './serveAppsGuard.types';

export const APPS_HEADERS = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff'
};

export const APPS_STATUS_BY_CODE: Record<AppsServerErrorCode, number> = {
	PROJECT_NOT_FOUND: 404,
	PRODUCTION_APPROVAL_REQUIRED: 403,
	REVISION_CONFLICT: 409,
	NEW_VERSION_DOES_NOT_START: 422,
	ENVIRONMENT_ASLEEP: 409,
	APP_NOT_SHOWN_IN_HUB: 403,
	NOT_LIVE: 409
};

const approvalSchema = z.strictObject({
	approved: z.boolean(),
	approvedBy: z.string().trim().min(1).max(120),
	environment: z.string().trim().min(1).max(64),
	version: z.string().trim().min(1).max(64),
	approvedAt: z.string().trim().max(64).optional()
});

const actionBodySchema = z.strictObject({
	versionToRelease: z.string().trim().min(1).max(64),
	expectedRevision: z.string().trim().min(1).max(64),
	approval: approvalSchema.optional(),
	idempotencyKey: z.string().trim().min(8).max(128).optional(),
	newVersionStarts: z.boolean().optional(),
	refused: z.boolean().optional(),
	refusedBy: z.string().trim().min(1).max(120).optional()
});

export type { AppsActionBody };

export const appsJson = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: APPS_HEADERS });

export const appsErrorResponse = (r: Extract<AppsServerResult<unknown>, { ok: false }>) =>
	appsJson(
		{
			error: r.code,
			message: r.message,
			...(r.outcome ? { outcome: r.outcome } : {})
		},
		APPS_STATUS_BY_CODE[r.code]
	);

export async function appsActorId(request: Request, deps: AppsServerDeps): Promise<string | null> {
	const session = await deps.sessions?.resolve(request);
	if (!session?.actor.id) return null;
	const ok =
		session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects');
	return ok ? session.actor.id : null;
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

export function checkAppsRequest(
	request: Request,
	action: AppsRouteAction,
	params?: Record<string, string | undefined>
): { projectId: string; env?: string } | Response {
	const projectId = params?.project?.trim() ?? '';
	if (!projectId) return appsJson({ error: 'not-found' }, 404);
	if (action === 'list') {
		return request.method === 'GET' ? { projectId } : appsJson({ error: 'method-denied' }, 405);
	}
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
