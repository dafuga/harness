import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../../configs/development-tooling/hubEnvConfig';
import {
	deriveReleaseIdempotencyKey,
	listProjectEnvironments,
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

async function recordOutcome(
	intent: AppsReleaseIntent,
	body: AppsActionBody,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	const prior: AppsReleaseOutcome | null = store.getOutcome
		? await store.getOutcome(intent.idempotencyKey)
		: null;
	const result = recordReleaseOutcome({
		intent,
		newVersionStarts: body.newVersionStarts,
		refused: body.refused,
		refusedBy: body.refusedBy,
		existingOutcomes: prior ? { [prior.idempotencyKey]: prior } : undefined
	});
	if (!result.ok) {
		if (result.outcome) {
			await store.saveIntent?.(intent);
			await store.saveOutcome?.(result.outcome);
		}
		return appsErrorResponse(result);
	}
	if (!result.data.replayed) {
		await store.saveIntent?.(intent);
		await store.saveOutcome?.(result.data);
	}
	return appsJson({ intent, outcome: result.data }, 200);
}

async function finishMutation(
	action: Exclude<AppsRouteAction, 'list'>,
	intent: AppsReleaseIntent,
	body: AppsActionBody,
	store: NonNullable<AppsServerDeps['store']>
): Promise<Response> {
	if (action === 'release') return recordOutcome(intent, body, store);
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
	const intentResult = prepareReleaseIntent({
		project,
		actorId: ctx.actorId,
		action,
		environment: ctx.env,
		versionToRelease: body.versionToRelease,
		expectedRevision: body.expectedRevision,
		approval: body.approval,
		idempotencyKey: key,
		existingIntents: prior ? { [prior.idempotencyKey]: prior } : undefined
	});
	if (!intentResult.ok) return appsErrorResponse(intentResult);
	if (action === 'open' && !intentResult.data.replayed && project) {
		const blocked = checkOpenableViewer(project, ctx.env, body.expectedRevision);
		if (blocked) return blocked;
	}
	return finishMutation(action, intentResult.data, body, ctx.store);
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

/** Dispatches a registered Hub factory operation to AppsServerFactory (intent-only without a store). */
export function handleAppsOperation(
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	const action = OP_MAP[operation];
	if (!action) return Promise.resolve(new Response(null, { status: 404 }));
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	return serveAppsServer(
		event.request,
		action,
		{ sessions: overviewSessions(config), store: null },
		event.params
	);
}
