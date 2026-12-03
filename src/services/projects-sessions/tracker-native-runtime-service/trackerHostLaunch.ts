// @harness-uid u_bl6xl2h4a3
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
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerHostLaunchConfig,
	TrackerHostAdapterConfig,
	TrackerHostRepository,
	TrackerHostLaunchEffects
} from './nativeTrackerHostEffects.types';
import type { TrackerHostDispatchSettings, TrackerHostRouteItem } from './trackerHostLaunch.types';
import { approvedRoute, chooseTrackerHost } from './trackerHostRoutes';
import { configuredTrackerProviderHold } from './trackerProviderHolds';
import { spokeNucPermit } from './trackerHubPermits';
import { adapterProjectCapacity } from './trackerAdapterProjectCapacity';
import { trackerHostRunner } from './trackerHostRunner';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import { HostConcurrencyService } from '../../execution-runtimes/HostConcurrencyService';
import { HostAdmissionReadings } from '../../execution-runtimes/host-concurrency-service/HostAdmissionReadings';

export function trackerHostLaunch(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	effects: TrackerHostLaunchEffects = {}
): NonNullable<TrackerNativeRuntimeOptions['dispatch']> {
	const { nucPermit } = effects;
	const driver = trackerHostLaunchPort(config, effects.workerClient, effects.transcriptRoots);
	const settings = trackerLaunchSettings(store.node, config, effects.hostResources);
	const { node, repositories, opsWorkdir, hostResources, concurrency } = settings;
	const routeFor = (item: TrackerHostRouteItem) =>
		approvedRoute(item, repositories, node, opsWorkdir);
	const tmux = trackerLaunchTmux(config, node, effects.tmuxExecutable);
	const host = trackerHostRunner(store, driver, routeFor, {
		nucPermit,
		tmux,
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
			concurrency,
			refreshConcurrency: settings.refreshConcurrency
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
				concurrency
			}),
			providerHold: configuredTrackerProviderHold(store, config.codexPausedUntil, effects.now),
			...trackerHostModelPolicy(store, config, effects)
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
	const adaptive =
		'managed' in config &&
		(process.platform === 'darwin' || process.platform === 'linux') &&
		!injectedResources;
	if (!adaptive) return { node, repositories, opsWorkdir, hostResources };
	// The hub reads the host ahead of admission: a blocking reading would run requests inside it.
	const readings = new HostAdmissionReadings();
	const concurrency = new HostConcurrencyService({
		sample: readings.sample,
		identity: readings.identity
	});
	const refreshConcurrency = () => readings.refresh(concurrency.staleOwners());
	return { node, repositories, opsWorkdir, hostResources, concurrency, refreshConcurrency };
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
		concurrency,
		refreshConcurrency
	}: {
		repositories: ReadonlyMap<string, TrackerHostRepository>;
		hostResources?: TrackerHostResources;
		concurrency?: HostConcurrencyService;
		refreshConcurrency?: () => Promise<void>;
	}
) {
	return {
		...host.runner,
		async refresh(...args: Parameters<typeof host.runner.refresh>) {
			await hostResources?.refresh?.();
			await refreshConcurrency?.();
			await host.runner.refresh(...args);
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
