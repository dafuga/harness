// @harness-uid u_bl6xl2h4a3
import { statSync } from 'node:fs';
import {
	freeHostSessionSlots,
	occupiedHostSlots,
	trackerHostAdmission
} from './trackerHostAdmission';
import { TrackerHostResourceAdapter } from '../../../adapters/projects-sessions/TrackerHostResourceAdapter';
import { trackerHostLaunchPort } from './trackerHostLaunchPort';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import { trackerHostModelPolicy } from './trackerHostModelPick';
import type { TrackerDispatchPolicy } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerHostLaunchConfig,
	TrackerHostAdapterConfig,
	TrackerHostRepository,
	TrackerHostLaunchEffects
} from './nativeTrackerHostEffects.types';
import type {
	TrackerHostDispatchSettings,
	TrackerHostRoute,
	TrackerHostRouteItem,
	TrackerHostRunnerOptions,
	TrackerHostTarget
} from './trackerHostLaunch.types';
import { clearTrackerQuotaHold, configuredTrackerProviderHold } from './trackerProviderHolds';
import { adapterProjectCapacity } from './trackerAdapterProjectCapacity';
import { spokeNucPermit } from './trackerHubPermits';
import { trackerHostRunner } from './trackerHostRunner';
import { antigravityClaudePool, trackerAntigravityQuotaRefresh } from './trackerQuotaReading';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import { HostConcurrencyService } from '../../execution-runtimes/HostConcurrencyService';
import { sampleHostAdmission } from '../../execution-runtimes/host-concurrency-service/sampleHostAdmission';

const macNodes = new Set(['daniel-primary-mbp', 'harbor-mbp-2']);
export function trackerHostLaunch(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	effects: TrackerHostLaunchEffects = {}
): NonNullable<TrackerNativeRuntimeOptions['dispatch']> {
	const { nucPermit } = effects;
	const driver = trackerHostLaunchPort(config, effects.workerClient, effects.transcriptRoots);
	const { node, repositories, opsWorkdir, hostResources, concurrency } = trackerLaunchSettings(
		store.node,
		config,
		effects.hostResources
	);
	const routeFor = (item: TrackerHostRouteItem) =>
		approvedRoute(item, repositories, node, opsWorkdir);
	const host = trackerHostRunner(store, driver, routeFor, {
		nucPermit,
		tmux: trackerLaunchTmux(config, node, effects.tmuxExecutable),
		legacyRunDirectory: config.legacyRunDirectory,
		verifyCommand: (run) =>
			[...repositories.values()].find(({ repo }) => repo === run.source_repo)?.verify,
		now: effects.now,
		automaticEnabled: effects.automaticEnabled
	});
	return {
		runner: trackerCapacityRunner(host, store, config, {
			repositories,
			hostResources,
			now: effects.now,
			concurrency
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
				concurrency,
				nucPermit
			}),
			providerHold: configuredTrackerProviderHold(store, config.codexPausedUntil, effects.now),
			...trackerHostModelPolicy(store, config, { ...effects, routeFor })
		},
		...hostDueSchedule(config, effects.adapter)
	};
}
function trackerLaunchSettings(
	storeNode: string,
	config: TrackerHostLaunchConfig,
	injectedResources?: TrackerHostResources
) {
	const node = canonicalNode(storeNode, {});
	const repositories = new Map(
		Object.entries(config.repositories).map(([project, route]) => [project.toLowerCase(), route])
	);
	const opsWorkdir = 'managed' in config ? config.managed.opsWorkdir : undefined;
	const hostResources =
		injectedResources ?? ('managed' in config ? new TrackerHostResourceAdapter() : undefined);
	const concurrency =
		'managed' in config &&
		(process.platform === 'darwin' || process.platform === 'linux') &&
		!injectedResources
			? new HostConcurrencyService({ sample: sampleHostAdmission })
			: undefined;
	return { node, repositories, opsWorkdir, hostResources, concurrency };
}

function hostDueSchedule(config: TrackerHostLaunchConfig, adapter?: TrackerHostAdapterConfig) {
	const [enabled, adapterDue] = [config.due !== false, adapter?.scheduleDue === true];
	return {
		scheduleDue: enabled || adapterDue,
		due: () => ({ enabled, paused: false, localDue: true, adapterDue })
	};
}
function trackerLaunchTmux(config: TrackerHostLaunchConfig, node: string, configured?: string) {
	const executable = configured ?? ('managed' in config ? config.managed.tmux : undefined);
	return executable ? new TrackerTmuxAdapter({ executable, node }) : undefined;
}

function trackerCapacityRunner(
	host: ReturnType<typeof trackerHostRunner>,
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	{
		repositories,
		hostResources,
		now = Date.now,
		concurrency
	}: {
		repositories: ReadonlyMap<string, TrackerHostRepository>;
		hostResources?: TrackerHostResources;
		now?: () => number;
		concurrency?: HostConcurrencyService;
	}
) {
	const agy = 'managed' in config ? config.managed.native?.agy : undefined;
	const refreshQuota = trackerAntigravityQuotaRefresh(store, agy, {
		now,
		partnerRefilled: () => clearTrackerQuotaHold(store, antigravityClaudePool)
	});
	return {
		...host.runner,
		async refresh(...tick: Parameters<typeof host.runner.refresh>) {
			await Promise.all([hostResources?.refresh?.(), refreshQuota(tick[0])]);
			await host.runner.refresh(...tick);
			concurrency?.launcher(occupiedHostSlots(store));
		},
		capacity: () => {
			const adaptive = concurrency?.launcher(occupiedHostSlots(store));
			return {
				freeSlots: adaptive?.freeSlots ?? freeHostSessionSlots(store, config, hostResources),
				...(adaptive && { sessionTarget: adaptive.sessions.target }),
				projects: adapterProjectCapacity(config, repositories)
			};
		}
	};
}

function chooseTrackerHost(
	routeFor: TrackerHostRoute,
	node: string
): TrackerDispatchPolicy['chooseHost'] {
	return (item, { requestedNode }) => {
		const route = routeFor(item);
		if (!route || (requestedNode && canonicalNode(requestedNode, {}) !== node)) {
			return {
				node: null,
				why: 'no approved Tracker repository or operations workdir on the selected computer'
			};
		}
		return {
			node,
			why:
				'workdir' in route
					? 'approved local operations workdir'
					: 'approved local Tracker repository'
		};
	};
}

function approvedRoute(
	item: TrackerHostRouteItem,
	repositories: ReadonlyMap<string, TrackerHostRepository>,
	node: string,
	opsWorkdir?: string
): TrackerHostTarget | undefined {
	const project = (item.project ?? item.agent)?.toLowerCase();
	const route = project
		? repositories.get(project)
		: [...repositories.values()].find(({ repo }) => item.repo === repo);
	if (!route) return approvedOpsWorkdir(item, node, opsWorkdir);
	if (item.repo && item.repo !== route.repo) return undefined;
	return route.platform !== 'macos' || macNodes.has(node) ? route : undefined;
}

function approvedOpsWorkdir(item: TrackerHostRouteItem, node: string, workdir?: string) {
	if (item.repo || item.project || !workdir || !macNodes.has(node)) return undefined;
	if (statSync(workdir, { throwIfNoEntry: false })?.isDirectory())
		return { workdir, platform: 'macos' } as const;
	return undefined;
}

/** Build the host launch dispatch from configured host effects, when launch is enabled. */
export function configuredHostDispatch(
	store: TrackerPersistenceService,
	effects: TrackerNativeRuntimeOptions['hostEffects'],
	settings: TrackerHostDispatchSettings
) {
	const { launch, watchdog, adapter, workerClient } = effects ?? {};
	const { now, automaticEnabled, ladderConfig, links } = settings;
	return launch
		? trackerHostLaunch(store, launch, {
				workerClient,
				nucPermit: spokeNucPermit(store, links),
				hostResources: effects?.hostResources,
				automaticEnabled,
				transcriptRoots: watchdog?.transcriptRoots,
				recoverDroppedSessions: watchdog && ('tmux' in watchdog || 'driver' in watchdog),
				adapter,
				now,
				ladderConfig,
				tmuxExecutable: watchdog && 'tmux' in watchdog ? watchdog.tmux : undefined
			})
		: undefined;
}
