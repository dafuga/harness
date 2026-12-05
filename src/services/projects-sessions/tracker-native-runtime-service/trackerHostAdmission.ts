// @harness-uid u_bl6xl2h4a3
import { statfsSync } from 'node:fs';
import { trackerResourceHoldPrefix } from '../../../utils/projects-sessions/trackerHostResourceHold';
import type { HostConcurrencyService } from '../../execution-runtimes/HostConcurrencyService';
import { geminiTaskHold } from '../../../utils/agents-providers/trackerModelRoute';
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy
} from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerNucWorkHold } from '../tracker-machine-service/trackerLaunchPlacement';
import { trackerProviderHold, trackerRunQuotaPool } from './trackerProviderHolds';
import type {
	TrackerHostAdapterConfig,
	TrackerHostLaunchConfig,
	TrackerHostRepository
} from './nativeTrackerHostEffects.types';
import type { TrackerHostRoute, TrackerHostTarget } from './trackerHostLaunch.types';
import type { TrackerNucPermit, TrackerOccupiedRun } from './trackerHostAdmission.types';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import { trackerHostRamSlots, trackerHostResourceAdmission } from './trackerHostResourceAdmission';
import { trackerRouteBackend } from './trackerHostLaunchPort';
import {
	trackerMachineRole,
	trackerMacRole
} from '../../../utils/projects-sessions/trackerMachineStatus';
import { trackerAntigravityRemaining } from './trackerQuotaReading';
import { trackerTaskTable } from './trackerTaskTable';

export const trackerHostCapacityHold = 'Tracker host is at session capacity';

export function trackerHostAdmission(
	store: TrackerPersistenceService,
	{
		config,
		adapter,
		routeFor,
		hostResources,
		concurrency,
		nucPermit,
		now = Date.now
	}: {
		config: TrackerHostLaunchConfig;
		adapter?: TrackerHostAdapterConfig;
		routeFor: TrackerHostRoute;
		hostResources?: TrackerHostResources;
		concurrency?: HostConcurrencyService;
		nucPermit?: TrackerNucPermit;
		now?: () => number;
	}
): TrackerDispatchPolicy['admit'] {
	const cap = trackerHostSessionCap(store.node, config);
	const hostHold = trackerHostResourceAdmission(store, config, {
		resources: hostResources,
		adaptive: Boolean(concurrency),
		occupied: () => occupiedHostRuns(store)
	});
	return (item, intent, rung, reserve) => {
		const route = routeFor(item);
		if (!route || !configuredLane(config, route))
			return 'no approved Tracker repository or platform for this node';
		if (!concurrency && occupiedHostSlots(store) >= cap) return trackerHostCapacityHold;
		const unavailable = providerAdmissionHold(store, rung, now(), {
			config,
			route,
			item,
			scopedJournal: Boolean(nucPermit)
		});
		if (unavailable) return unavailable;
		const shortage = hostHold(item, route);
		if (shortage) return shortage;
		const dueDisk = adapterDueDisk(item.adapterDueOwner, store.node, adapter);
		return (
			dueDiskHold(intent.source, { config, route, dueDisk }) ??
			adaptiveCapacityHold(concurrency, store, reserve)
		);
	};
}

function adaptiveCapacityHold(
	concurrency: HostConcurrencyService | undefined,
	store: TrackerPersistenceService,
	reserve?: boolean
) {
	if (!concurrency) return null;
	const capacity = concurrency.launcher(occupiedHostSlots(store), reserve);
	if (capacity.admitted || capacity.freeSlots) return null;
	return capacity.reason ? trackerResourceHoldPrefix + capacity.reason : trackerHostCapacityHold;
}

function nucAdmissionHold(
	item: TrackerDispatchItem,
	route: TrackerHostTarget,
	scopedJournal?: boolean
) {
	const repo = 'workdir' in route ? route.workdir : route.repo;
	return (
		trackerNucWorkHold(item, repo, scopedJournal) ??
		(route.platform === 'macos' ? 'Mac-bound or sensitive work is unavailable on dcnuc3' : null)
	);
}

export function trackerHostSessionCap(node: string, config: TrackerHostLaunchConfig): number {
	if (config.maxConcurrent !== undefined) return config.maxConcurrent;
	if (trackerMacRole(trackerMachineRole(node))) return 20;
	return node === 'dcnuc3' ? 6 : 2;
}

export function freeHostSessionSlots(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	resources?: TrackerHostResources
): number {
	const free = trackerHostSessionCap(store.node, config) - occupiedHostSlots(store);
	return Math.max(0, Math.min(free, trackerHostRamSlots(store.node, resources)));
}

function providerAdmissionHold(
	store: TrackerPersistenceService,
	rung: { cli: string; model: string } | null | undefined,
	now: number,
	{
		config,
		route,
		item,
		scopedJournal
	}: {
		config: TrackerHostLaunchConfig;
		route: TrackerHostTarget;
		item: TrackerDispatchItem;
		scopedJournal?: boolean;
	}
) {
	const nucHold = store.node === 'dcnuc3' && nucAdmissionHold(item, route, scopedJournal);
	if (nucHold) return nucHold;
	if (!rung) return null;
	const { cli, model } = rung;
	if (cli === 'gemini')
		return geminiAdmissionHold(config, route, item) ?? geminiQuotaHold(store, model, now);
	if (cli !== 'codex' && cli !== 'claude') return 'no supported Tracker provider';
	return trackerProviderHold(store, cli, now);
}

function geminiQuotaHold(store: TrackerPersistenceService, model: string, now: number) {
	const pool = trackerRunQuotaPool('gemini', model);
	const held = trackerProviderHold(store, pool, now);
	if (held || pool !== 'gemini' || !trackerTaskTable(store, undefined, now)?.defaultAntigravity)
		return held;
	return trackerAntigravityRemaining(store, pool, now) === null
		? `Gemini quota is unknown on ${store.node}`
		: null;
}

function geminiAdmissionHold(
	config: TrackerHostLaunchConfig,
	route: TrackerHostTarget,
	item: TrackerDispatchItem
) {
	const repo = 'workdir' in route ? route.workdir : route.repo;
	const taskHold = geminiTaskHold(item, repo);
	if (taskHold) return taskHold;
	if ('driver' in config || trackerRouteBackend(route) !== 'native' || !config.managed.native?.agy)
		return 'this host has no configured native Antigravity CLI';
	if (config.managed.native.egress?.items.includes(item.id))
		return 'Gemini is unavailable for this Tracker item’s egress policy';
	return null;
}

/** Only runs the launcher is truly running hold a slot; leftover tmux sessions never do. */
const slotRuns = `FROM runs r
	LEFT JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
	LEFT JOIN items i ON i.id = r.item_id
	WHERE r.state IN ('running','verifying')
	OR (r.state = 'queued' AND json_extract(m.v, '$.dispatch_at') IS NOT NULL)`;

export function occupiedHostSlots(store: TrackerPersistenceService): number {
	const { count } = store.database.prepare(`SELECT count(*) AS count ${slotRuns}`).get() as {
		count: number;
	};
	return count;
}

/** The runs behind that count, for the watchdog's slot report. */
export function occupiedHostRuns(store: TrackerPersistenceService): TrackerOccupiedRun[] {
	return store.database
		.prepare(
			`SELECT r.id, r.item_id AS itemId, r.state, r.cli, r.tmux, r.watch_pane AS watchPane,
			r.started_at AS startedAt, r.resumed_at AS resumedAt, i.status, i.deleted,
			((i.needs_daniel = 1 AND coalesce(i.resolved, 0) = 0) OR i.chief_review IS NOT NULL) AS waiting
			${slotRuns} ORDER BY r.id`
		)
		.all() as unknown as TrackerOccupiedRun[];
}

function trackerAdapterDiskHold(
	path: string,
	{ freePct, freeGB }: NonNullable<TrackerHostAdapterConfig['dueDisk']>
): string | null {
	try {
		const fs = statfsSync(path);
		const available = fs.bavail * fs.bsize;
		const percent = (100 * fs.bavail) / fs.blocks;
		if (!Number.isFinite(available) || !Number.isFinite(percent))
			return 'Tracker adapter disk sample unavailable';
		return available / 1e9 < freeGB || percent < freePct
			? 'Tracker adapter due launch is held by its disk thresholds'
			: null;
	} catch {
		return 'Tracker adapter disk sample unavailable';
	}
}

function configuredLane(config: TrackerHostLaunchConfig, route: TrackerHostTarget): boolean {
	if ('driver' in config) return true;
	if (trackerRouteBackend(route) === 'docker') return !!config.managed.docker;
	return !!config.managed.native && (route.platform === 'macos' || process.platform === 'linux');
}

function adapterDueDisk(
	owner: string | null | undefined,
	node: string,
	adapter?: TrackerHostAdapterConfig
) {
	return owner === node ? adapter?.dueDisk : undefined;
}

function dueDiskHold(
	source: string,
	{
		config,
		route,
		dueDisk
	}: {
		config: TrackerHostLaunchConfig;
		route: TrackerHostTarget;
		dueDisk: TrackerHostAdapterConfig['dueDisk'];
	}
) {
	if (source !== 'due' || !dueDisk) return null;
	const repoHold = trackerAdapterDiskHold('workdir' in route ? route.workdir : route.repo, dueDisk);
	if (repoHold || 'driver' in config) return repoHold;
	return trackerAdapterDiskHold(config.managed.stateDirectory, dueDisk);
}

export function adapterProjectCapacity(
	config: TrackerHostLaunchConfig,
	repositories: ReadonlyMap<string, TrackerHostRepository>
) {
	const projects: Record<string, { freePct: number; freeGB: number }> = {};
	if (!('managed' in config)) return projects;
	for (const [project, route] of repositories) {
		if (!canAdvertiseAdapterRoute(config.managed, route)) continue;
		try {
			const disks = [statfsSync(route.repo), statfsSync(config.managed.stateDirectory)];
			projects[project] = {
				freeGB: Math.floor(Math.min(...disks.map(({ bavail, bsize }) => (bavail * bsize) / 1e9))),
				freePct: Math.floor(Math.min(...disks.map(({ bavail, blocks }) => (100 * bavail) / blocks)))
			};
		} catch {
			// A host without its checkout or worktree filesystem cannot take the task.
		}
	}
	return projects;
}

function canAdvertiseAdapterRoute(
	config: Extract<TrackerHostLaunchConfig, { managed: unknown }>['managed'],
	route: TrackerHostRepository
) {
	return trackerRouteBackend(route) === 'native'
		? process.platform === (route.platform === 'macos' ? 'darwin' : 'linux') &&
				Boolean(config.native)
		: process.platform === 'linux' && Boolean(config.docker);
}
