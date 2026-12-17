// @harness-uid u_gvqtr5mdwv
import {
	canonicalNode,
	trackerFleetNodes
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerItemInput } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerItemSnapshot } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';

export function planNativeLaunch(
	fields: TrackerItemInput,
	current: TrackerItemSnapshot | undefined,
	node: string,
	source: 'manual' | 'automatic'
) {
	const desired = String(fields.computer ?? current?.computer ?? 'auto');
	const target = launchTarget(desired, node);
	if (current?.auto && (current.status === 'open' || current.status === 'in_progress')) {
		return existingNativeLaunch(fields, current, target);
	}
	return {
		...fields,
		computer: target,
		launch_target: target,
		launch_source: source,
		launch_pick: null
	};
}

function existingNativeLaunch(
	fields: TrackerItemInput,
	current: TrackerItemSnapshot,
	target: string
) {
	const previousTarget = current.launch_target ?? current.computer ?? target;
	const optionsMatch = (['project', 'repo', 'model'] as const).every(
		(key) => (fields[key] ?? current[key]) === current[key]
	);
	const sensitiveMatches =
		Boolean(fields.sensitive ?? current.sensitive) === Boolean(current.sensitive);
	if (target !== previousTarget || !optionsMatch || !sensitiveMatches) {
		throw trackerItemError(
			'launch already queued; cancel it before changing its target or options',
			409
		);
	}
	return {
		...fields,
		auto: current.auto,
		computer: current.computer,
		launch_target: previousTarget,
		launch_source: current.launch_source
	};
}

function launchTarget(input: string, node: string) {
	const wanted = input.trim().toLowerCase();
	if (wanted === 'auto' || !wanted) return node;
	const target = canonicalNode(wanted, {});
	if (target === node || trackerFleetNodes.includes(target)) return target;
	throw trackerItemError('computer must be mac, mb2, box, auto, or this Tracker node');
}
