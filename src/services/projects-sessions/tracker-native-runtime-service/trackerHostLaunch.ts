// @harness-uid u_bl6xl2h4a3
import { trackerManagedMuseHold } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerManagedMuseCommand';
import { trackerHostWatchdogConfig } from './trackerHostWatchdogConfig';
import {
	adapterProjectCapacity,
	freeHostSessionSlots,
	trackerHostAdmission
} from './trackerHostAdmission';
import { TrackerHostResourceAdapter } from '../../../adapters/projects-sessions/TrackerHostResourceAdapter';
import { trackerHostLaunchPort } from './trackerHostLaunchPort';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerHostLaunchConfig,
	TrackerHostRepository
} from './nativeTrackerHostEffects.types';
import type {
	TrackerHostDispatchSettings,
	TrackerHostLaunchEffects,
	TrackerHostRoute,
	TrackerHostRouteItem
} from './trackerHostLaunch.types';
import { clearTrackerQuotaHold, configuredTrackerProviderHold } from './trackerProviderHolds';
import { trackerHostRunner } from './trackerHostRunner';
import { trackerAutolaunchPaused } from './nativeTrackerDuePolicy';
import { guardStartResources } from './trackerStartResourceGuard';
import { antigravityClaudePool, trackerAntigravityQuotaRefresh } from './trackerQuotaReading';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import { hasLocalMuseKey } from '../../../utils/projects-sessions/trackerMuseKey';
import { trackerHostModelPolicy } from './trackerHostModelPick';
import type { CachedDockerDaemonProbe } from './trackerDockerDaemonProbe.types';
import type { CachedWorkflowPushProbe } from './trackerWorkflowPushProbe.types';
import { workflowPushCapacityFields } from './trackerWorkflowPushGuard';
import { hostCapabilityProbes, hostPreflightCapabilities } from './trackerHostCapabilityProbes';
import { approvedRoute, chooseTrackerHost } from './trackerHostRouteApproval';
const verifyFor =
	(repositories: ReadonlyMap<string, TrackerHostRepository>) =>
	(run: { source_repo?: string | null }) =>
		[...repositories.values()].find(({ repo }) => repo === run.source_repo)?.verify;

export function trackerHostLaunch(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	effects: TrackerHostLaunchEffects = {}
): NonNullable<TrackerNativeRuntimeOptions['dispatch']> {
	const driver = trackerHostLaunchPort(config, effects.workerClient, effects.transcriptRoots);
	const node = canonicalNode(store.node, {});
	const repositories = new Map(
		Object.entries(config.repositories).map(([project, route]) => [project.toLowerCase(), route])
	);
	const opsWorkdir = 'managed' in config ? config.managed.opsWorkdir : undefined;
	const hostResources =
		effects.hostResources ?? ('managed' in config ? new TrackerHostResourceAdapter() : undefined);
	const routeFor = (item: TrackerHostRouteItem) =>
		approvedRoute(item, repositories, node, opsWorkdir);
	const probes = hostCapabilityProbes(effects, config, repositories);
	const host = hostRunnerFor({ store, driver, routeFor, config, effects, node, repositories });
	const adapterDue = effects.adapter?.scheduleDue === true;
	return {
		runner: trackerCapacityRunner(host, store, config, {
			repositories,
			hostResources,
			routeFor,
			now: effects.now,
			...(probes.advertisesDocker && { dockerProbe: probes.dockerProbe }),
			workflowPushProbe: probes.workflowPushProbe
		}),
		sessions: host.sessions,
		policy: {
			timezone: 'Europe/Lisbon',
			recoverDroppedSessions: effects.recoverDroppedSessions,
			automaticEnabled: effects.automaticEnabled,
			chooseHost: chooseTrackerHost(routeFor, node),
			localRepoAvailable: (item) => Boolean(routeFor(item)),
			opsWorkdirAvailable: (item) => 'workdir' in (routeFor(item) ?? {}),
			admit: trackerHostAdmission(store, {
				...effects,
				config,
				routeFor,
				hostResources,
				checkoutBusy: driver.checkoutBusy
			}),
			providerHold: configuredTrackerProviderHold(store, config.codexPausedUntil, effects.now),
			preflightCapabilities: hostPreflightCapabilities(effects, config, probes),
			...trackerHostModelPolicy(store, config, { ...effects, routeFor })
		},
		scheduleDue: config.due !== false || adapterDue,
		due: () => ({ enabled: config.due !== false, paused: false, localDue: true, adapterDue })
	};
}

function hostRunnerFor(input: {
	store: TrackerPersistenceService;
	driver: ReturnType<typeof trackerHostLaunchPort>;
	routeFor: TrackerHostRoute;
	config: TrackerHostLaunchConfig;
	effects: TrackerHostLaunchEffects;
	node: string;
	repositories: ReadonlyMap<string, TrackerHostRepository>;
}) {
	const { store, driver, routeFor, config, effects, node, repositories } = input;
	return trackerHostRunner(store, driver, routeFor, {
		tmux: trackerLaunchTmux(config, node, effects.tmuxExecutable),
		legacyRunDirectory: config.legacyRunDirectory,
		verifyCommand: verifyFor(repositories),
		now: effects.now,
		automaticEnabled: effects.automaticEnabled,
		paused: effects.paused,
		limits: { maxRunMinutes: config.maxRunMinutes, stallMinutes: config.stallMinutes }
	});
}

function trackerLaunchTmux(config: TrackerHostLaunchConfig, node: string, configured?: string) {
	const executable = configured ?? ('managed' in config ? config.managed.tmux : undefined);
	return executable ? new TrackerTmuxAdapter({ executable, node }) : undefined;
}

function trackerCapacityRunner(
	host: ReturnType<typeof trackerHostRunner>,
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	deps: {
		repositories: ReadonlyMap<string, TrackerHostRepository>;
		routeFor: TrackerHostRoute;
		hostResources?: TrackerHostResources;
		now?: () => number;
		dockerProbe?: CachedDockerDaemonProbe;
		workflowPushProbe?: CachedWorkflowPushProbe;
	}
) {
	const { hostResources, routeFor, now = Date.now, dockerProbe, workflowPushProbe } = deps;
	const agy = 'managed' in config ? config.managed.native?.agy : undefined;
	const refreshQuota = trackerAntigravityQuotaRefresh(store, agy, {
		now,
		partnerRefilled: () => clearTrackerQuotaHold(store, antigravityClaudePool)
	});
	return {
		...host.runner,
		start: guardStartResources(host.runner.start, { store, config, routeFor, hostResources, now }),
		refresh: async (...tick: Parameters<typeof host.runner.refresh>) => {
			await Promise.all([
				hostResources?.refresh?.(),
				dockerProbe?.refresh(),
				workflowPushProbe?.refresh(),
				refreshQuota(tick[0])
			]);
			await host.runner.refresh(...tick);
		},
		capacity: () => hostCapacitySnapshot(store, config, deps)
	};
}

function hostCapacitySnapshot(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	deps: {
		repositories: ReadonlyMap<string, TrackerHostRepository>;
		hostResources?: TrackerHostResources;
		now?: () => number;
		dockerProbe?: CachedDockerDaemonProbe;
		workflowPushProbe?: CachedWorkflowPushProbe;
	}
) {
	const { repositories, hostResources, now = Date.now, dockerProbe, workflowPushProbe } = deps;
	const baseProjects = adapterProjectCapacity(config, repositories);
	const wf = workflowPushProbe
		? workflowPushCapacityFields(workflowPushProbe.read(), baseProjects)
		: { projects: baseProjects, workflowPush: undefined };
	return {
		freeSlots: freeHostSessionSlots(store, config, hostResources),
		...('managed' in config && config.managed.native
			? { museReady: trackerManagedMuseHold(now()) === null }
			: {}),
		projects: wf.projects,
		capabilities: {
			museKey: hasLocalMuseKey(),
			...(dockerProbe && { dockerDaemon: dockerProbe.read().state === 'ok' }),
			...(wf.workflowPush && { workflowPush: wf.workflowPush })
		}
	};
}

/** Build the host launch dispatch from configured host effects, when launch is enabled. */
export function configuredHostDispatch(
	store: TrackerPersistenceService,
	effects: TrackerNativeRuntimeOptions['hostEffects'],
	settings: TrackerHostDispatchSettings
) {
	const { launch, adapter, workerClient } = effects ?? {};
	if (!launch) return undefined;
	const watchdog = trackerHostWatchdogConfig(effects);
	const { now, role, automaticEnabled, ladderConfig } = settings;
	return trackerHostLaunch(store, launch, {
		workerClient,
		hostResources: effects?.hostResources,
		automaticEnabled,
		paused: role ? () => trackerAutolaunchPaused(store, role) : undefined,
		transcriptRoots: watchdog?.transcriptRoots,
		recoverDroppedSessions: watchdog && ('tmux' in watchdog || 'driver' in watchdog),
		adapter,
		now,
		ladderConfig,
		tmuxExecutable: watchdog && 'tmux' in watchdog ? watchdog.tmux : undefined
	});
}
