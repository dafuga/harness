// @harness-uid u_hlwlmsclx6
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { clearInterval, setInterval } from 'node:timers';
import {
	resourceRequestSchema,
	moduleTaskCheckLabel,
	type ResourceContext,
	type ResourceJob,
	type ResourceRequest,
	type ResourceSnapshot
} from '../../core/execution-runtimes/resourceTypes';
import { resourceConfig, resourceHome } from '../../utils/execution-runtimes/resourceConfig';
import { resourceContext } from '../../utils/execution-runtimes/resourceContext';
import { inheritedLeaseContext } from './resource-queue-service/inheritedLease';
import { resourceIdentity } from '../../utils/execution-runtimes/resourceIdentity';
import { ProcessIdentityAdapter } from '../agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { ResourceMonitorService } from './resource-queue-service/ResourceMonitorService';
import { ResourceQueueRepository } from './resource-queue-service/ResourceQueueRepository';
import type { Dependencies, RunOptions } from './ResourceQueueService.types';
import { ResourceQueueError } from './ResourceQueueService.types';
export type { Dependencies, RunOptions } from './ResourceQueueService.types';
export class ResourceQueueService {
	readonly home: string;
	readonly queue: ResourceQueueRepository;
	private readonly monitor: ResourceMonitorService;
	private readonly env: Record<string, string | undefined>;
	constructor(options: Dependencies = {}) {
		this.env = options.env ?? process.env;
		this.home = resolve(options.home ?? resourceHome(this.env));
		this.queue = new ResourceQueueRepository(this.home);
		this.monitor = new ResourceMonitorService({
			home: this.home,
			queue: this.queue,
			adapter: options.monitor
		});
	}
	snapshot(): Promise<ResourceSnapshot> {
		return this.monitor.snapshot();
	}

	async run<T>(
		input: ResourceRequest,
		action: (context: ResourceContext) => Promise<T>,
		options: RunOptions = {}
	): Promise<T> {
		const request = resourceRequestSchema.parse(input),
			env = options.env ?? this.env;
		options.signal?.throwIfAborted();
		if (
			options.waitTimeoutMs !== undefined &&
			(!Number.isFinite(options.waitTimeoutMs) || options.waitTimeoutMs <= 0)
		)
			throw new ResourceQueueError('Invalid resource queue wait timeout');
		const inherited = await inheritedLeaseContext(
			request,
			{ ...env, HARNESS_RESOURCES_HOME: this.home },
			this.queue
		);
		if (inherited) return action(inherited);
		const id = await this.enqueue(request, env);
		try {
			await this.monitor.wait(id, request, options);
			options.signal?.throwIfAborted();
			return await this.execute(
				resourceContext(id, request, { ...env, HARNESS_RESOURCES_HOME: this.home }, this.queue),
				action
			);
		} finally {
			this.queue.remove(id);
		}
	}
	private async enqueue(
		request: ResourceRequest,
		env: Record<string, string | undefined>
	): Promise<string> {
		const inherited = env.HARNESS_RESOURCE_LEASE;
		// Asked without holding the event loop: a synchronous command here loses other children.
		const own = await new ProcessIdentityAdapter().read(process.pid);
		const parent = inherited
			? await this.parent(inherited, request, own.exists === undefined)
			: undefined;
		const identity = queueRequestOwner(own.startedAt, parent);
		const delegating = delegatedCheck(parent?.modelTurn, this.env.TRACKER_RUN_ID, request.label);
		if (this.queue.all().length >= 512) throw new ResourceQueueError('Resource queue is full');
		const id = randomUUID(),
			now = Date.now();
		this.queue.add({
			...request,
			...(delegating && { label: moduleTaskCheckLabel, priority: 'coding' as const }),
			parentId: inherited === '' ? undefined : inherited,
			id,
			ownerPid: identity.pid,
			ownerStarted: identity.startedAt,
			state: 'queued',
			createdAt: now,
			heartbeatAt: now,
			notice: null
		});
		return id;
	}
	private async execute<T>(
		context: ResourceContext,
		action: (context: ResourceContext) => Promise<T>
	): Promise<T> {
		let pending: Promise<void> | undefined;
		const timer = setInterval(() => {
			pending ??= this.monitor
				.heartbeat(context.id)
				.catch(() => undefined)
				.finally(() => {
					pending = undefined;
				});
		}, resourceConfig(this.home).pollMs);
		try {
			return await action(context);
		} finally {
			clearInterval(timer);
			await pending;
		}
	}

	close(): void {
		this.queue.close();
	}

	private async parent(id: string, request: ResourceRequest, sandboxed: boolean) {
		const parent = this.queue.all().find((job) => job.id === id && job.state === 'running');
		if (!parent || (!(sandboxed && parent.modelTurn) && !(await resourceIdentity(parent))))
			throw new ResourceQueueError('Invalid inherited resource lease');
		if (request.cpus > parent.cpus || request.memoryMiB > parent.memoryMiB)
			throw new ResourceQueueError('Nested work exceeds its parent resource reservation');
		return parent;
	}
}

function queueRequestOwner(startedAt: string | null, parent: ResourceJob | undefined) {
	if (startedAt) return { pid: process.pid, startedAt };
	if (parent?.modelTurn) return { pid: parent.ownerPid, startedAt: parent.ownerStarted };
	throw new ResourceQueueError('Cannot establish resource request owner');
}

function delegatedCheck(
	modelTurn: true | undefined,
	trackerRun: string | undefined,
	label: string
) {
	return modelTurn ?? (Boolean(trackerRun) && label === 'Managed work');
}
