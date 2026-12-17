import { parseBody } from '../protocol/hubRoutes';
import { ModelStatusConflictError } from './ModelStatusConflictError';
import type { ModelStatusSqlStore } from './ModelStatusSqlStore';
import { modelStatusJobName } from './modelStatusConstants';
import type { ModelStatusCaller, ModelStatusRouteDeps } from './modelStatus.types';
import {
	enforcePublishFence,
	modelStatusJson,
	parseFenceRequest,
	parseOwnerSwitch
} from './modelStatusFenceEnforcement';
import { resolveModelRoute } from './resolveModelRoute';
import { validatePublishInput, validateRouteQuery } from './validateModelStatus';

function canPublish(deps: ModelStatusRouteDeps, caller: ModelStatusCaller): boolean {
	if (caller.admin || !deps.ingestNodes?.length) return true;
	return deps.ingestNodes.includes(caller.peer);
}

function handlePublish(
	deps: ModelStatusRouteDeps,
	body: string,
	caller: ModelStatusCaller
): Response {
	if (!canPublish(deps, caller)) {
		return modelStatusJson(403, { error: 'caller not authorized to publish model-status' });
	}
	const input = validatePublishInput(parseBody(body), deps.now());
	const blocked = enforcePublishFence(deps, input, caller);
	if (blocked) return blocked;
	try {
		const outcome = deps.store.publish(input, caller.peer);
		if (!outcome.replayed) deps.onPublished?.();
		return modelStatusJson(200, outcome);
	} catch (error) {
		if (error instanceof ModelStatusConflictError) {
			return modelStatusJson(409, { error: error.message });
		}
		throw error;
	}
}

function handleRouteQuery(deps: ModelStatusRouteDeps, body: string): Response {
	const query = validateRouteQuery(parseBody(body));
	const current = deps.store.current();
	if (!current) return modelStatusJson(404, { error: 'model-status table not initialized' });
	return modelStatusJson(200, { ok: true, decision: resolveModelRoute(current, query) });
}

function handleJobFence(
	deps: ModelStatusRouteDeps,
	body: string,
	caller: ModelStatusCaller
): Response {
	if (deps.macNode && caller.peer !== deps.macNode) {
		return modelStatusJson(403, { error: 'caller is not the configured mac jobs node' });
	}
	const reply = deps.fence.fence(parseFenceRequest(body), {
		owner: 'mac',
		dbId: deps.dbId,
		maxSeq: deps.maxSeq()
	});
	return modelStatusJson(200, reply);
}

function handleOwnerSwitch(
	deps: ModelStatusRouteDeps,
	body: string,
	caller: ModelStatusCaller
): Response {
	if (!caller.admin) return modelStatusJson(401, { error: 'unauthorized' });
	const reply = deps.fence.switchOwner(parseOwnerSwitch(body));
	return modelStatusJson(reply.ok ? 200 : 409, reply);
}

/** Route handler for model-status ingestion, readback, native routing, and job fencing. */
export function routeModelStatus(
	deps: ModelStatusRouteDeps,
	request: { method: string; path: string; body: string; caller: ModelStatusCaller }
): Response | undefined {
	switch (`${request.method} ${request.path}`) {
		case 'GET /sync/model-status':
			return modelStatusJson(200, {
				ok: true,
				record: deps.store.current() ?? null,
				fence: deps.fence.stateOf(modelStatusJobName)
			});
		case 'POST /sync/model-status':
			return handlePublish(deps, request.body, request.caller);
		case 'POST /sync/model-status/route':
			return handleRouteQuery(deps, request.body);
		case 'POST /sync/job-fence':
			return handleJobFence(deps, request.body, request.caller);
		case 'POST /admin/job-owner':
			return handleOwnerSwitch(deps, request.body, request.caller);
		default:
			return undefined;
	}
}

/** Build the due_policy payload fragment for GET /sync/pull so spokes converge automatically. */
export function modelStatusPullPolicy(store: ModelStatusSqlStore, now: number) {
	const fragment = store.duePolicyFragment();
	return Object.keys(fragment).length > 0 ? { paused: false, at: now, ...fragment } : undefined;
}
