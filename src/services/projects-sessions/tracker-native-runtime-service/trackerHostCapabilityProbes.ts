// @harness-uid u_bl6xl2h4a3
import type { TrackerDispatchPolicy } from '../../agents-providers/TrackerDispatcherService.types';
import type {
	TrackerHostLaunchConfig,
	TrackerHostRepository
} from './nativeTrackerHostEffects.types';
import type { TrackerHostLaunchEffects } from './trackerHostLaunch.types';
import {
	dockerDaemonCapability,
	githubWorkflowPushCapability,
	preflightTrackerCapabilities,
	trackerTaskNeedsDockerDaemon,
	trackerTaskNeedsWorkflowPush
} from './trackerWorkerCapabilities';
import {
	cachedDockerDaemonProbe,
	dockerProbeProfilePatch,
	probeDockerDaemon
} from './trackerDockerDaemonProbe';
import type { CachedDockerDaemonProbe } from './trackerDockerDaemonProbe.types';
import {
	probeHostWorkflowPush,
	type CachedWorkflowPushProbe,
	type WorkflowPushProbeResult
} from './trackerWorkflowPushProbe';
import { workflowPushProfilePatch } from './trackerWorkflowPushGuard';

const emptyWorkflowProbeResult: WorkflowPushProbeResult = { repositories: {}, projectRepos: {} };

/** Cache workflow-push probe results with a short TTL so preflight and capacity stay non-blocking. */
export function cachedWorkflowPushProbe(
	probe: () => WorkflowPushProbeResult | Promise<WorkflowPushProbeResult>,
	ttlMs = 60_000,
	now: () => number = Date.now
): CachedWorkflowPushProbe {
	let cached: { at: number; result: WorkflowPushProbeResult } | undefined;
	let refreshing: Promise<void> | undefined;
	const isFresh = () => Boolean(cached && now() - cached.at < ttlMs);
	const refresh = (): Promise<void> => {
		if (isFresh()) return Promise.resolve();
		if (refreshing) return refreshing;
		const next = probe();
		if (!(typeof next === 'object' && next !== null && 'then' in next)) {
			cached = { at: now(), result: next };
			return Promise.resolve();
		}
		refreshing = next
			.then(
				(result) => {
					cached = { at: now(), result };
				},
				() => {
					cached = { at: now(), result: emptyWorkflowProbeResult };
				}
			)
			.finally(() => {
				refreshing = undefined;
			});
		return refreshing;
	};
	return {
		read: () => {
			if (!isFresh()) void refresh();
			return isFresh() && cached ? cached.result : emptyWorkflowProbeResult;
		},
		refresh
	};
}

export function hostCapabilityProbes(
	effects: TrackerHostLaunchEffects,
	config: TrackerHostLaunchConfig,
	repositories: ReadonlyMap<string, TrackerHostRepository>
): {
	dockerProbe: CachedDockerDaemonProbe;
	advertisesDocker: boolean;
	workflowPushProbe: CachedWorkflowPushProbe;
} {
	const trustedMetadata = (effects.capabilities ?? config.capabilities)?.workflowPush;
	return {
		dockerProbe: cachedDockerDaemonProbe(effects.dockerProbe ?? (() => probeDockerDaemon({}))),
		advertisesDocker:
			Boolean(effects.dockerProbe) || ('managed' in config && Boolean(config.managed.docker)),
		workflowPushProbe: cachedWorkflowPushProbe(
			effects.workflowPushProbe ?? (() => probeHostWorkflowPush(repositories, { trustedMetadata }))
		)
	};
}

export function hostPreflightCapabilities(
	effects: TrackerHostLaunchEffects,
	config: TrackerHostLaunchConfig,
	probes: {
		dockerProbe: CachedDockerDaemonProbe;
		workflowPushProbe: CachedWorkflowPushProbe;
	}
): TrackerDispatchPolicy['preflightCapabilities'] {
	return (item, target) => {
		let profile = effects.capabilities ?? config.capabilities;
		if (trackerTaskNeedsDockerDaemon(item))
			profile = {
				...profile,
				...dockerProbeProfilePatch(
					probes.dockerProbe.read(),
					dockerDaemonCapability,
					profile?.hostCapabilities
				)
			};
		if (trackerTaskNeedsWorkflowPush(item))
			profile = workflowPushProfilePatch(
				probes.workflowPushProbe.read(),
				item,
				githubWorkflowPushCapability,
				profile
			);
		return preflightTrackerCapabilities(item, target, profile);
	};
}
