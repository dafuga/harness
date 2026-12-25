import { modelPolicyReceiptPath } from './modelPolicyReceipt';
import type { ModelStatusSqlStore } from './ModelStatusSqlStore';
import type { ModelStatusCaller, ModelStatusRouteDeps } from './modelStatus.types';
import {
	modelStatusJson,
	parseFenceRequest,
	parseOwnerSwitch
} from './modelStatusFenceEnforcement';
import { ModelsServerFactory } from './ModelsServerFactory';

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
			return new ModelsServerFactory(deps).status();
		case 'POST /sync/model-status':
			return new ModelsServerFactory(deps).publish(request.body, request.caller);
		case `POST ${modelPolicyReceiptPath}`:
			return new ModelsServerFactory(deps).receipt(request.body, request.caller);
		case 'POST /sync/model-status/route':
			return new ModelsServerFactory(deps).route(request.body);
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
