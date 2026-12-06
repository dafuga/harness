// @harness-uid u_rzwbowd472
import { randomUUID } from 'node:crypto';
import type {
	ResourceContext,
	ResourceRequest
} from '../../../core/execution-runtimes/resourceTypes';
import { ProcessIdentityAdapter } from '../../agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { resourceHome } from '../../../utils/execution-runtimes/resourceConfig';
import { resourceContext } from '../../../utils/execution-runtimes/resourceContext';
import { ResourceQueueError } from '../ResourceQueueError';
import { ResourceQueueRepository } from '../resource-queue-service/ResourceQueueRepository';

/** Give an already admitted model turn a parent identity for nested local shell checks. */
export async function withModuleModelTurn<T>(
	run: (context: ResourceContext) => Promise<T>,
	home: string = resourceHome()
): Promise<T> {
	const { startedAt } = new ProcessIdentityAdapter().find(process.pid);
	if (!startedAt) throw new ResourceQueueError('Cannot establish model turn owner');
	const queue = new ResourceQueueRepository(home);
	const id = randomUUID();
	const request: ResourceRequest = {
		label: 'Module model turn',
		priority: 'coding',
		cpus: 1,
		memoryMiB: 2048
	};
	const now = Date.now();
	try {
		queue.add({
			...request,
			id,
			modelTurn: true,
			state: 'running',
			ownerPid: process.pid,
			ownerStarted: startedAt,
			createdAt: now,
			heartbeatAt: now,
			notice: null
		});
		try {
			return await run(resourceContext(id, request, { HARNESS_RESOURCES_HOME: home }, queue));
		} finally {
			queue.remove(id);
		}
	} finally {
		queue.close();
	}
}
