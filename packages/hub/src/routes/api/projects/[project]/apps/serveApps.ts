import { version } from '$app/environment';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../../configs/development-tooling/hubEnvConfig';
import {
	deployedHubProject,
	deriveReleaseIdempotencyKey,
	listProjectEnvironments,
	normAppsEnv,
	prepareReleaseIntent,
	recordReleaseOutcome
} from '../../../../../lib/factories/AppsServerFactory';
import type {
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../../../../lib/factories/AppsServerFactory.types';
import type {
	HubApiFactoryEvent,
	HubApiFactoryOperation
} from '../../../../../lib/factories/hubApiFactoryDispatch.types';
import { overviewSessions } from '../../../tracker-overview/trackerOverviewPolicy';
import { createAppsBucketStore } from './appsStore';
import type { AppsServerReceipt } from './appsStore.types';
import {
	appsActorId,
	appsErrorResponse,
	appsJson,
	checkAppsRequest,
	checkOpenableViewer,
	readAppsActionBody,
	type AppsActionBody
} from './serveAppsGuard';
import type { AppsRouteAction, AppsServerDeps } from './serveApps.types';

const OP_MAP: Record<string, AppsRouteAction> = {
	default: 'list',
	'apps-list': 'list',
	'apps-open': 'open',
	'apps-start': 'start',
	'apps-release': 'release'
};

function receiptMatches(receipt: AppsServerReceipt | null, intent: AppsReleaseIntent): boolean {
	if (!receipt) return false;
	return (
		receipt.projectId === intent.projectId &&
		normAppsEnv(receipt.environment) === intent.environment &&
		receipt.versionToRelease === intent.versionToRelease &&
		receipt.idempotencyKey === intent.idempotencyKey
	);
}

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
	const receipt = (await store.getReceipt?.(intent.projectId, intent.idempotencyKey)) ?? null;
	if (!receiptMatches(receipt, intent)) {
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
	return applyReceipt(intent, receipt!, store);
}

async function finishMutation(
	action: Exclude<AppsRouteAction, 'list'>,
	intent: AppsReleaseIntent,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	if (action === 'release') return recordOutcome(intent, store);
	if (!intent.replayed) await store.saveIntent?.(intent);
	return appsJson({ intent }, intent.replayed ? 200 : 202);
}

async function handleMutation(
	action: Exclude<AppsRouteAction, 'list'>,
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
		const actorId = await appsActorId(request, deps);
		if (!actorId) return appsJson({ error: 'not-found' }, 404);
		const target = checkAppsRequest(request, action, params);
		if (target instanceof Response) return target;
		if (!deps.store) return appsJson({ error: 'unavailable' }, 503);
		if (action === 'list') {
			const listed = listProjectEnvironments(
				await deps.store.getProject(target.projectId),
				actorId
			);
			return listed.ok ? appsJson(listed.data) : appsErrorResponse(listed);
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
	const action = OP_MAP[operation];
	if (!action) return Promise.resolve(new Response(null, { status: 404 }));
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() || '';
	const store =
		config.CACHE && ownerId ? createAppsBucketStore(config.CACHE, ownerId, Date.now()) : null;
	if (store && action === 'list') {
		const stored = store.getProject;
		store.getProject = async (id) =>
			(await stored(id)) ?? deployedHubProject(id, ownerId, config, version);
	}
	return serveAppsServer(
		event.request,
		action,
		{ sessions: overviewSessions(config), store },
		event.params
	);
}
