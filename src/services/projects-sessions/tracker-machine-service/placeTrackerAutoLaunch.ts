import type { PlanLaunch } from './placeTrackerAutoLaunch.types';
// @harness-uid u_jey45slspx
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	hostHasCapabilities,
	itemNotesFromStore,
	trackerRequiredCapabilities
} from './trackerLaunchCapabilities';
import {
	reportedHostCapabilities,
	trackerCapableLaunchHost,
	trackerDesktopLaunchHost,
	trackerLaunchPlacement
} from './trackerLaunchPlacement';
import type { TrackerFleetView } from './trackerLaunchPlacement.types';

/**
 * Place requests with no computer preference before planning the launch. An existing queue
 * keeps its target. Desktop work queues on the primary Mac even when its slots are busy.
 */
export function placeTrackerAutoLaunch(plan: PlanLaunch, view: TrackerFleetView): PlanLaunch {
	return (fields, current, source) => {
		const requested = String(fields.computer ?? current?.computer ?? 'auto')
			.trim()
			.toLowerCase();
		const item = launchSubject({ ...current, ...fields }, view, current?.id);
		const required = trackerRequiredCapabilities(item);
		if (requested && requested !== 'auto') {
			assertRequestedCapabilities(requested, view, required);
			return plan(fields, current, source);
		}
		const placed = automaticLaunchTarget(item, current, view, required);
		return plan(placed ? { ...fields, computer: placed } : fields, current, source);
	};
}

function assertRequestedCapabilities(
	requested: string,
	view: TrackerFleetView,
	required: readonly string[]
): void {
	if (!required.length) return;
	const target = canonicalNode(requested, {});
	const available = reportedHostCapabilities(view, target);
	if (available && !hostHasCapabilities(available, required)) {
		throw trackerItemError(
			`${target} lacks the Muse key capability required for this Ember task`,
			409
		);
	}
}

function automaticLaunchTarget(
	item: ReturnType<typeof launchSubject>,
	current: Parameters<PlanLaunch>[1],
	view: TrackerFleetView,
	required: readonly string[]
) {
	const queued = current?.auto ? (current.launch_target ?? current.computer) : undefined;
	if (queued != null) return queued;
	if (item.repo) return undefined;
	if (required.length) return requireCapableHost(item, view);
	return trackerDesktopLaunchHost(item) ?? trackerLaunchPlacement(item, view)?.node;
}

function requireCapableHost(
	item: ReturnType<typeof launchSubject>,
	view: TrackerFleetView
): string {
	const capable = trackerLaunchPlacement(item, view)?.node ?? trackerCapableLaunchHost(item, view);
	if (capable) return capable;
	throw trackerItemError(
		'no computer with the Muse key capability is available for this Ember task',
		409
	);
}

function launchSubject(
	fields: Parameters<PlanLaunch>[0],
	view: TrackerFleetView,
	itemId?: string | null
) {
	const text = (value: unknown) => (typeof value === 'string' ? value : null);
	const { title, notes, project, agent, model, repo, sensitive } = fields;
	const notesLog = itemNotesFromStore(view.machines.store.database, itemId);
	return {
		title: text(title),
		notes: text(notes),
		project: text(project),
		agent: text(agent),
		model: text(model),
		repo: text(repo),
		sensitive: Boolean(sensitive),
		...(notesLog.length ? { notes_log: notesLog } : {})
	};
}
