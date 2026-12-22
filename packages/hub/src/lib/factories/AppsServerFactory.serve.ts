import { version } from '$app/environment';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import {
	deriveReleaseIdempotencyKey,
	listProjectEnvironments,
	prepareReleaseIntent,
	recordReleaseOutcome
} from './AppsServerFactory';
import type { AppsReleaseIntent, AppsReleaseOutcome } from './AppsServerFactory.types';
import type { HubApiFactoryEvent, HubApiFactoryOperation } from './hubApiFactoryDispatch.types';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { resolveOwnerProject } from '../../routes/api/projects/[project]/ownerProjectScope';
import { createAppsBucketStore } from './AppsServerFactory.store';
import type { AppsServerReceipt } from './AppsServerFactory.store.types';
import {
	APPS_OP_MAP,
	confirmReleaseReceipt,
	handleBuildOpen,
	handleBuildsList
} from './AppsServerFactory.buildRoutes';
import {
	appsActor,
	appsErrorResponse,
	appsJson,
	checkAppsRequest,
	checkOpenableViewer,
	readAppsActionBody,
	type AppsActionBody
} from './AppsServerFactory.guard';
import type { AppsRouteAction, AppsServerDeps } from './AppsServerFactory.serve.types';

async function applyReceipt(
	intent: AppsReleaseIntent,
	receipt: AppsServerReceipt,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	const result = recordReleaseOutcome({
		intent,
		newVersionStarts: receipt.newVersionStarts,
		refused: receipt.refused,
		refusedBy: receipt.refusedBy
	});
	if (!result.ok) {
		if (result.outcome) {
			await store.saveIntent?.(intent);
			await store.saveOutcome?.(result.outcome);
		}
		return appsErrorResponse(result);
	}
	await store.saveIntent?.(intent);
	await store.saveOutcome?.(result.data);
	return appsJson({ intent, outcome: result.data }, 200);
}

async function recordOutcome(
	intent: AppsReleaseIntent,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	const prior: AppsReleaseOutcome | null =
		(await store.getOutcome?.(intent.idempotencyKey)) ?? null;
	if (prior) {
		const replayed = recordReleaseOutcome({
			intent,
			existingOutcomes: { [prior.idempotencyKey]: prior }
		});
		return replayed.ok
			? appsJson({ intent, outcome: replayed.data }, 200)
			: appsErrorResponse(replayed);
	}
	const found = (await store.getReceipt?.(intent.projectId, intent.idempotencyKey)) ?? null;
	const receipt = confirmReleaseReceipt(found, intent);
	if (!receipt) {
		if (!intent.replayed) await store.saveIntent?.(intent);
		return appsJson(
			{
				error: 'RECEIPT_REQUIRED',
				message: 'No server-authoritative release receipt exists for this intent.',
				intent
			},
			503
		);
	}
	return applyReceipt(intent, receipt, store);
}

async function finishMutation(
	action: 'open' | 'start' | 'release',
	intent: AppsReleaseIntent,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	if (action === 'release') return recordOutcome(intent, store);
	if (!intent.replayed) await store.saveIntent?.(intent);
	return appsJson({ intent }, intent.replayed ? 200 : 202);
}

async function handleMutation(
	action: 'open' | 'start' | 'release',
	body: AppsActionBody,
	ctx: {
		actorId: string;
		projectId: string;
		env: string;
		store: NonNullable<AppsServerDeps['store']>;
	}
): Promise<Response> {
	const project = await ctx.store.getProject(ctx.projectId);
	const key = deriveReleaseIdempotencyKey({
		project,
		action,
		environment: ctx.env,
		versionToRelease: body.versionToRelease,
		expectedRevision: body.expectedRevision,
		idempotencyKey: body.idempotencyKey
	});
	const prior = ctx.store.getIntent ? await ctx.store.getIntent(key) : null;
	const approval =
		action !== 'open' && ctx.store.getApproval
			? await ctx.store.getApproval(ctx.projectId, ctx.env, body.versionToRelease)
			: null;
	const intentResult = prepareReleaseIntent({
		project,
		actorId: ctx.actorId,
		action,
		environment: ctx.env,
		versionToRelease: body.versionToRelease,
		expectedRevision: body.expectedRevision,
		approval,
		idempotencyKey: key,
		existingIntents: prior ? { [prior.idempotencyKey]: prior } : undefined
	});
	if (!intentResult.ok) return appsErrorResponse(intentResult);
	if (action === 'open' && !intentResult.data.replayed && project) {
		const blocked = checkOpenableViewer(project, ctx.env, body.expectedRevision);
		if (blocked) return blocked;
	}
	return finishMutation(action, intentResult.data, ctx.store);
}

/** Serves AppsServerFactory routes with private-no-store, same-origin POST, and 404 masking. */
export async function serveAppsServer(
	request: Request,
	action: AppsRouteAction,
	deps: AppsServerDeps,
	params?: Record<string, string | undefined>
): Promise<Response> {
	try {
		const actor = await appsActor(request, deps);
		if (!actor) return appsJson({ error: 'not-found' }, 404);
		const { actorId, native } = actor;
		const target = checkAppsRequest(request, action, params, native);
		if (target instanceof Response) return target;
		if (!deps.store) return appsJson({ error: 'unavailable' }, 503);
		if (action === 'list') {
			const listed = listProjectEnvironments(
				await deps.store.getProject(target.projectId),
				actorId
			);
			return listed.ok ? appsJson(listed.data) : appsErrorResponse(listed);
		}
		if (action === 'builds') return await handleBuildsList(target.projectId, actorId, deps.store);
		if (action === 'build-open') {
			const ctx = {
				actorId,
				projectId: target.projectId,
				version: target.version!,
				store: deps.store
			};
			return await handleBuildOpen(request, ctx);
		}
		const body = await readAppsActionBody(request);
		if (!body) return appsJson({ error: 'invalid-input' }, 400);
		return await handleMutation(action, body, {
			actorId,
			projectId: target.projectId,
			env: target.env!,
			store: deps.store
		});
	} catch {
		return appsJson({ error: 'unavailable' }, 503);
	}
}

/** Dispatches a registered Hub factory operation backed by the owner-scoped CACHE bucket store. */
export function handleAppsOperation(
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	const action = APPS_OP_MAP[operation];
	if (!action) return Promise.resolve(new Response(null, { status: 404 }));
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() ?? '';
	if (!ownerId) return Promise.resolve(appsJson({ error: 'not-found' }, 404));
	const now = Date.now();
	const store = config.CACHE ? createAppsBucketStore(config.CACHE, ownerId, now) : null;
	if (store && config.CACHE) {
		const bucket = config.CACHE;
		store.getProject = async (id) => {
			const trusted = await resolveOwnerProject(id, {
				bucket,
				ownerId,
				config,
				hubVersion: version,
				now
			});
			return trusted?.appProject ?? null;
		};
	}
	return serveAppsServer(
		event.request,
		action,
		{ ownerId, sessions: overviewSessions(config), store },
		event.params
	);
}
