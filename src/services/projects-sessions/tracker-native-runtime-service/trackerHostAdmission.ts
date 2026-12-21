// @harness-uid u_bl6xl2h4a3
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy
} from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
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
import { trackerMuseKeyAdmissionHold } from '../../../utils/projects-sessions/trackerMuseKey';
import {
	adapterDueDiskHold,
	configuredLane,
	providerAdmissionHold
} from './trackerHostAdmissionChecks';

export { adapterProjectCapacity } from './trackerHostAdmissionChecks';

export const trackerHostCapacityHold = 'Tracker host is at session capacity';
export const trackerHostCheckoutHold = 'waiting for another repository checkout on this computer';

export function trackerHostAdmission(
	store: TrackerPersistenceService,
	options: {
		config: TrackerHostLaunchConfig;
		adapter?: TrackerHostAdapterConfig;
		routeFor: TrackerHostRoute;
		hostResources?: TrackerHostResources;
		checkoutBusy?: () => boolean;
		now?: () => number;
	}
): TrackerDispatchPolicy['admit'] {
	const { config, adapter, routeFor, hostResources, checkoutBusy, now = Date.now } = options;
	const cap = trackerHostSessionCap(store.node, config);
	const hostHold = trackerHostResourceAdmission(store, config, {
		resources: hostResources,
		occupied: () => occupiedHostRuns(store)
	});
	return (item, intent, rung) => {
		const route = routeFor(item);
		if (!route || !configuredLane(config, route))
			return 'no approved Tracker repository or platform for this node';
		const busy = hostSlotHold(store, cap, { item, route, checkoutBusy });
		if (busy) return busy;
		const unavailable =
			trackerMuseKeyAdmissionHold(item) ??
			providerAdmissionHold(store, rung, now(), { config, route, item });
		if (unavailable) return unavailable;
		const shortage = hostHold(item, route);
		if (shortage) return shortage;
		const adapterDue = intent.source === 'due' && item.adapterDueOwner === store.node;
		return adapterDue ? adapterDueDiskHold({ config, route, dueDisk: adapter?.dueDisk }) : null;
	};
}

function hostSlotHold(
	store: TrackerPersistenceService,
	cap: number,
	{
		item,
		route,
		checkoutBusy
	}: { item: TrackerDispatchItem; route: TrackerHostTarget; checkoutBusy?: () => boolean }
): string | null {
	if (occupiedHostSlots(store) >= cap) return trackerHostCapacityHold;
	if (!checkoutBusy?.() || !('repo' in route) || item.checkout?.mode === 'none') return null;
	return trackerRouteBackend(route) === 'native' && route.worktree === false
		? null
		: trackerHostCheckoutHold;
}

export function trackerHostSessionCap(node: string, config: TrackerHostLaunchConfig): number {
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
