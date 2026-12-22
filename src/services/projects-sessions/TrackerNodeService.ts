// @harness-uid u_gvqtr5mdwv
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';
import { openSqlite } from '../../adapters/development-tooling/openSqlite';
import { tryAcquireTrackerSqliteLease } from '../../adapters/projects-sessions/TrackerAdapterLeaseAdapter';
import { TrackerNativeRuntimeService } from './TrackerNativeRuntimeService';
import type { TrackerNodeOwner, TrackerNodeOwnership } from './TrackerNodeService.types';
import { defaultDetachedCheckPort } from './tracker-supervisor-service/detachedCheckPort';
import { TrackerSupervisorService } from './TrackerSupervisorService';
import {
	trackerSyncPort,
	verifyTrackerDatabasePath,
	verifyTrackerLegacyFence
} from './tracker-node-service/trackerNodeConfig';
import { trackerSealedTicks } from './tracker-sealed-sync/trackerSealedTick';
import type { TrackerSealedNodeOptions } from './tracker-sealed-sync/TrackerSealedSyncService.types';
import type { TrackerNodeConfig } from './tracker-node-service/trackerNodeConfig.types';
import {
	bindTrackerListener,
	trackerNodeApi,
	trackerNodeStatusPayload,
	trackerNodeSync,
	unavailable
} from './tracker-node-service/trackerNodeListeners';
import { bindTrackerStatusFrontDoor } from './tracker-node-service/trackerStatusFrontDoor';
import { trackerNodeOwnership } from './tracker-node-service/trackerNodeOwnership';
import { agentControlTicks } from './tracker-node-service/agent-pause/agentControlTicks';
import { trackerJobsRuntime } from './tracker-node-service/trackerJobsRuntime';
import { trackerNodeRuntime } from './tracker-node-service/trackerNodeRuntime';
import { TrackerNodeStartupError } from './tracker-node-service/TrackerNodeStartupError';
import { holdLegacySupervisorSocket } from './tracker-node-service/holdLegacySupervisorSocket';

/** Owns the foreground Tracker node, both listeners, and its journal lease. */
export class TrackerNodeService {
	async start(
		config: TrackerNodeConfig,
		enrolledScopes: readonly TrackerSealedNodeOptions[] = []
	): Promise<TrackerNodeOwner> {
		const checkpoint = verifyTrackerLegacyFence(config);
		verifyTrackerDatabasePath(config.database);
		const options = trackerNodeRuntime(config);
		const release = tryAcquireTrackerSqliteLease(config.database + '.supervisor-lock.sqlite');
		if (!release) throw new TrackerNodeStartupError('Tracker journal is already owned');
		const owner = trackerNodeOwnership(release);
		try {
			const { api, ...ports } = await bindTrackerNode(config, owner, checkpoint);
			return startRuntime(config, owner, { api, ports, options, checkpoint, enrolledScopes });
		} catch (error) {
			await owner.close(false);
			throw error;
		}
	}
}

function startRuntime(
	config: TrackerNodeConfig,
	owner: TrackerNodeOwnership,
	context: {
		api: { refresh: () => void };
		ports: { port: number; syncPort?: number };
		options: ReturnType<typeof trackerNodeRuntime>;
		checkpoint: string;
		enrolledScopes: readonly TrackerSealedNodeOptions[];
	}
): TrackerNodeOwner {
	owner.database = openSqlite(config.database);
	owner.runtime = new TrackerNativeRuntimeService(owner.database, context.options);
	owner.supervisor = new TrackerSupervisorService(owner.runtime, {
		detachedChecks: defaultDetachedCheckPort(owner.runtime.store.node),
		jobs: trackerJobsRuntime(owner.runtime, context.options, logTickFailure),
		ticks: {
			...trackerSealedTicks(owner.database, config.node, context.enrolledScopes),
			...agentControlTicks(config, owner.runtime, context.options)
		},
		onError: logTickFailure
	});
	context.api.refresh();
	owner.workers = owner.supervisor.run(owner.lifetime);
	return {
		node: config.node,
		...context.ports,
		pid: process.pid,
		checkpoint: context.checkpoint,
		workers: owner.workers,
		// Normal restarts (SIGTERM / launchctl kickstart) must not fail on historical native runs.
		// Explicit legacy rollback checks remain available via supervisor.assertLegacyRollbackSafe().
		close: () => owner.close(false)
	};
}

function logTickFailure(name: string, error: unknown): void {
	console.error(
		`tracker: ${new Date().toISOString()} ${name} tick failed: ${trackerFailureCause(error)}`
	);
}

async function bindTrackerNode(
	config: TrackerNodeConfig,
	owner: TrackerNodeOwnership,
	checkpoint: string
) {
	if (config.legacySupervisorSocket)
		owner.releaseSocket = await holdLegacySupervisorSocket(config.legacySupervisorSocket);
	const api = await bindTrackerStatusFrontDoor({
		port: config.apiPort,
		node: config.node,
		role: config.role,
		lifetime: owner.lifetime,
		readStatus: () =>
			owner.runtime && owner.supervisor
				? trackerNodeStatusPayload(owner.runtime, owner.supervisor, checkpoint)
				: undefined,
		handle: (request) =>
			owner.runtime && owner.supervisor
				? trackerNodeApi(request, owner.runtime, owner.supervisor, checkpoint)
				: unavailable()
	});
	owner.listeners.push(api);
	const syncPort = trackerSyncPort(config);
	if (syncPort !== undefined) {
		const sync = bindTrackerListener(syncPort, 'sync', owner.lifetime, (request) =>
			owner.runtime ? trackerNodeSync(request, owner.runtime) : unavailable()
		);
		owner.listeners.push(sync);
	}
	return { api, port: api.port, syncPort };
}
