import {
	deriveBuildOpenIdempotencyKey,
	listProjectBuilds,
	normAppsEnv,
	prepareBuildOpenIntent
} from '../../../../../lib/factories/AppsServerFactory';
import type { AppsReleaseIntent } from '../../../../../lib/factories/AppsServerFactory.types';
import type { AppsServerReceipt } from './appsStore.types';
import type { AppsRouteAction, AppsRouteStore } from './serveApps.types';
import { appsErrorResponse, appsJson, readAppsBuildOpenBody } from './serveAppsGuard';

export const APPS_OP_MAP: Record<string, AppsRouteAction> = {
	default: 'list',
	'apps-list': 'list',
	'apps-open': 'open',
	'apps-start': 'start',
	'apps-release': 'release',
	'apps-builds': 'builds',
	'apps-build-open': 'build-open'
};

export function appsReceiptMatches(
	receipt: AppsServerReceipt | null,
	intent: AppsReleaseIntent
): boolean {
	if (!receipt) return false;
	return (
		receipt.projectId === intent.projectId &&
		normAppsEnv(receipt.environment) === intent.environment &&
		receipt.versionToRelease === intent.versionToRelease &&
		receipt.idempotencyKey === intent.idempotencyKey
	);
}

/** Serves GET /api/projects/[project]/apps/builds for an authorized member. */
export async function handleBuildsList(
	projectId: string,
	actorId: string,
	store: AppsRouteStore
): Promise<Response> {
	const listed = listProjectBuilds(await store.getProject(projectId), actorId);
	return listed.ok ? appsJson(listed.data) : appsErrorResponse(listed);
}

/** Serves POST /api/projects/[project]/apps/builds/[version]/open as a typed intent only. */
export async function handleBuildOpen(
	request: Request,
	ctx: { actorId: string; projectId: string; version: string; store: AppsRouteStore }
): Promise<Response> {
	const body = await readAppsBuildOpenBody(request);
	if (!body) return appsJson({ error: 'invalid-input' }, 400);
	const project = await ctx.store.getProject(ctx.projectId);
	const key = deriveBuildOpenIdempotencyKey({
		project,
		version: ctx.version,
		expectedRevision: body.expectedRevision,
		idempotencyKey: body.idempotencyKey
	});
	const prior = ctx.store.getBuildIntent ? await ctx.store.getBuildIntent(key) : null;
	const approval = ctx.store.getApproval
		? await ctx.store.getApproval(ctx.projectId, 'build', ctx.version)
		: null;
	const result = prepareBuildOpenIntent({
		project,
		actorId: ctx.actorId,
		version: ctx.version,
		expectedRevision: body.expectedRevision,
		approval,
		idempotencyKey: key,
		existingIntents: prior ? { [prior.idempotencyKey]: prior } : undefined
	});
	if (!result.ok) return appsErrorResponse(result);
	if (!result.data.replayed) await ctx.store.saveBuildIntent?.(result.data);
	return appsJson({ intent: result.data }, result.data.replayed ? 200 : 202);
}
