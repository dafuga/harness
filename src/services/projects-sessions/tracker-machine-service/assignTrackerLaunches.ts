// @harness-uid u_pv25xvpjzz
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import {
	trackerHarnessLaunchHost,
	trackerLaunchHostAllowed,
	trackerLaunchPlacement
} from './trackerLaunchPlacement';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerFleetView, TrackerPlacementReservation } from './trackerLaunchPlacement.types';

/**
 * The hub assigns pending requests with missing or disallowed targets to eligible computers.
 */
export function assignTrackerLaunches(view: TrackerFleetView): void {
	const { store } = view.machines;
	const items = new TrackerItemReadRepository(store.database);
	const pending = store.database
		.prepare(
			`SELECT id FROM items i WHERE deleted = 0 AND auto IS NOT NULL
			AND status IN ('open','in_progress') AND coalesce(kind, 'task') = 'task'
			AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
			AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.item_id = i.id AND r.auto_token = i.auto)`
		)
		.all() as { id: string }[];
	const reserved = new Map<string, TrackerPlacementReservation>();
	for (const { id } of pending) assignPendingLaunch(items.getStored(id), view, reserved);
}

function assignPendingLaunch(
	item: TrackerItem,
	view: TrackerFleetView,
	reserved: Map<string, TrackerPlacementReservation>
) {
	const { store } = view.machines;
	const current = canonicalNode(item.launch_target ?? item.computer ?? 'auto', {});
	if (current !== 'auto' && trackerLaunchHostAllowed(item, current)) return;
	const placement = pendingPlacement(item, view, reserved);
	if (!placement || (current === 'auto' && placement.node === store.node)) return;
	store.appendLocal({
		itemId: item.id,
		fields: {
			computer: placement.node,
			launch_target: placement.node,
			'note+': `auto-launch: assigned to ${placement.node} (${placement.why})`
		}
	});
}

function pendingPlacement(
	item: TrackerItem,
	view: TrackerFleetView,
	reserved: Map<string, TrackerPlacementReservation>
) {
	const placed = trackerLaunchPlacement(item, view, reserved);
	if (placed) {
		reservePlacement(reserved, placed);
		return placed;
	}
	const node = trackerHarnessLaunchHost(item);
	return node ? { node, why: 'Harness fleet placement' } : undefined;
}

function reservePlacement(
	reserved: Map<string, TrackerPlacementReservation>,
	placed: NonNullable<ReturnType<typeof trackerLaunchPlacement>>
) {
	const used = reserved.get(placed.node) ?? { cores: 0, ramGB: 0, sessions: 0 };
	reserved.set(placed.node, {
		cores: used.cores + placed.demand.cores,
		ramGB: used.ramGB + placed.demand.ramGB,
		sessions: used.sessions + 1
	});
}
