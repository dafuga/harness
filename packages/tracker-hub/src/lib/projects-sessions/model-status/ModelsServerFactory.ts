import { parseBody } from '../protocol/hubRoutes';
import { ModelStatusConflictError } from './ModelStatusConflictError';
import { modelStatusJobName } from './modelStatusConstants';
import type { ModelStatusCaller, ModelStatusRouteDeps } from './modelStatus.types';
import { enforcePublishFence, modelStatusJson } from './modelStatusFenceEnforcement';
import { resolveModelRoute } from './resolveModelRoute';
import { validatePublishInput, validateRouteQuery } from './validateModelStatus';

function canPublish(deps: ModelStatusRouteDeps, caller: ModelStatusCaller): boolean {
	if (caller.admin || !deps.ingestNodes?.length) return true;
	return deps.ingestNodes.includes(caller.peer);
}

/** Signed Hub operations. Only authorized publishers can change the routing snapshot. */
export class ModelsServerFactory {
	constructor(private readonly deps: ModelStatusRouteDeps) {}

	status(): Response {
		return modelStatusJson(200, {
			ok: true,
			record: this.deps.store.current() ?? null,
			fence: this.deps.fence.stateOf(modelStatusJobName)
		});
	}

	publish(body: string, caller: ModelStatusCaller): Response {
		const { deps } = this;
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

	route(body: string): Response {
		const query = validateRouteQuery(parseBody(body));
		const current = this.deps.store.current();
		if (!current) return modelStatusJson(404, { error: 'model-status table not initialized' });
		const decision = resolveModelRoute(current, query);
		return decision
			? modelStatusJson(200, { ok: true, decision })
			: modelStatusJson(429, { error: 'no model with quota for this task' });
	}
}
