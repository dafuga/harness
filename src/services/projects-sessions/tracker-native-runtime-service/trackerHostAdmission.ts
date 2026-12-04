// @harness-uid u_bl6xl2h4a3
import { statfsSync } from 'node:fs';
import { geminiTaskHold } from '../../../utils/agents-providers/trackerModelRoute';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy
} from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerProviderHold } from './trackerProviderHolds';
import type {
	TrackerHostAdapterConfig,
	TrackerHostLaunchConfig
} from './nativeTrackerHostEffects.types';
import type { TrackerHostRoute, TrackerHostTarget } from './trackerHostLaunch.types';
import type { TrackerOccupiedRun } from './trackerHostAdmission.types';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import { trackerHostRamSlots, trackerHostResourceAdmission } from './trackerHostResourceAdmission';
import { trackerRouteBackend } from './trackerHostLaunchPort';
import {
	trackerMachineRole,
	trackerMacRole
} from '../../../utils/projects-sessions/trackerMachineStatus';

export const trackerHostCapacityHold = 'Tracker host is at session capacity';

/** An exclusive NUC reservation holds every launch other than the exact configured item. */
function trackerHostReservationHold(
	node: string,
	reservedItem: string | undefined,
	itemId: string
): string | null {
	return node === 'dcnuc3' && reservedItem && itemId !== reservedItem
		? `Tracker host is reserved for item ${reservedItem}`
		: null;
}

/** Use the approved route for local placement, applying the reservation in due previews. */
export function chooseTrackerHost(
	routeFor: TrackerHostRoute,
	node: string,
	reservedItem?: string
): TrackerDispatchPolicy['chooseHost'] {
	return (item, { requestedNode, source }) => {
		const route = routeFor(item);
		if (!route || (requestedNode && canonicalNode(requestedNode, {}) !== node)) {
			return {
				node: null,
				why: 'no approved Tracker repository or operations workdir on the selected computer'
			};
		}
		const hold = source === 'due' && trackerHostReservationHold(node, reservedItem, item.id);
		if (hold) return { node: null, why: hold };
		const why =
			'workdir' in route
				? 'approved local operations workdir'
				: 'approved local Tracker repository';
		return { node, why };
	};
}

export function trackerHostAdmission(
	store: TrackerPersistenceService,
	{
		config,
		adapter,
		routeFor,
		hostResources,
		now = Date.now
	}: {
		config: TrackerHostLaunchConfig;
		adapter?: TrackerHostAdapterConfig;
		routeFor: TrackerHostRoute;
		hostResources?: TrackerHostResources;
		now?: () => number;
	}
): TrackerDispatchPolicy['admit'] {
	const cap = trackerHostSessionCap(store.node, config);
	const hostHold = trackerHostResourceAdmission(store, config, {
		resources: hostResources,
		occupied: () => occupiedHostRuns(store)
	});
	return (item, intent, rung) => {
		const reservation = trackerHostReservationHold(store.node, config.reservedItem, item.id);
		if (reservation) return reservation;
		const route = routeFor(item);
		if (!configuredLane(config, route))
			return 'no approved Tracker repository or platform for this node';
		if (occupiedHostSlots(store) >= cap) return trackerHostCapacityHold;
		const unavailable = providerAdmissionHold(store, rung?.cli, now(), { config, route, item });
		if (unavailable) return unavailable;
		const shortage = hostHold(item, route);
		if (shortage) return shortage;
		const adapterDue = intent.source === 'due' && item.adapterDueOwner === store.node;
		return adapterDue ? adapterDueDiskHold({ config, route, dueDisk: adapter?.dueDisk }) : null;
	};
}

export function trackerHostSessionCap(node: string, config: TrackerHostLaunchConfig): number {
	if (node === 'dcnuc3') return Math.min(config.maxConcurrent ?? 8, 8);
	return config.maxConcurrent ?? (trackerMacRole(trackerMachineRole(node)) ? 20 : 2);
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
	cli: string | undefined,
	now: number,
	{
		config,
		route,
		item
	}: { config: TrackerHostLaunchConfig; route: TrackerHostTarget; item: TrackerDispatchItem }
) {
	if (!cli) return null;
	if (cli === 'gemini')
		return geminiAdmissionHold(config, route, item) ?? trackerProviderHold(store, cli, now);
	if (cli !== 'codex' && cli !== 'claude') return 'no supported Tracker provider';
	return trackerProviderHold(store, cli, now);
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

function configuredLane(
	config: TrackerHostLaunchConfig,
	route: TrackerHostTarget | undefined
): route is TrackerHostTarget {
	if (!route) return false;
	if ('driver' in config) return true;
	if (trackerRouteBackend(route) === 'docker') return !!config.managed.docker;
	return !!config.managed.native && (route.platform === 'macos' || process.platform === 'linux');
}

function adapterDueDiskHold({
	config,
	route,
	dueDisk
}: {
	config: TrackerHostLaunchConfig;
	route: TrackerHostTarget;
	dueDisk: TrackerHostAdapterConfig['dueDisk'];
}) {
	if (!dueDisk) return null;
	const repoHold = trackerAdapterDiskHold('workdir' in route ? route.workdir : route.repo, dueDisk);
	if (repoHold || 'driver' in config) return repoHold;
	return trackerAdapterDiskHold(config.managed.stateDirectory, dueDisk);
}
