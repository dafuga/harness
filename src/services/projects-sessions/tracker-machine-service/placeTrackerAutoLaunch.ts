import type { PlanLaunch } from './placeTrackerAutoLaunch.types';
// @harness-uid u_jey45slspx
import {
	trackerDesktopLaunchHost,
	trackerHarnessLaunchHost,
	trackerLaunchHostAllowed,
	trackerLaunchPlacement
} from './trackerLaunchPlacement';
import type { TrackerFleetView } from './trackerLaunchPlacement.types';
import {
	canonicalNode,
	trackerFleetNodes
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';

/**
 * Apply fleet placement to new requests. An existing launch preserves its identity and target.
 */
export function placeTrackerAutoLaunch(plan: PlanLaunch, view: TrackerFleetView): PlanLaunch {
	return (fields, current, source) => {
		if (current?.auto && (current.status === 'open' || current.status === 'in_progress'))
			return plan(fields, current, source);
		const computer = launchComputer(launchSubject({ ...current, ...fields }), view);
		return plan(computer ? { ...fields, computer } : fields, current, source);
	};
}

function launchComputer(item: ReturnType<typeof launchSubject>, view: TrackerFleetView) {
	const requested = canonicalNode(item.computer ?? 'auto', {});
	const fleet = trackerFleetNodes.includes(view.machines.store.node);
	if (requested && requested !== 'auto' && (!fleet || trackerLaunchHostAllowed(item, requested)))
		return undefined;
	return automaticLaunchTarget(item, view) ?? (fleet ? 'auto' : undefined);
}

function automaticLaunchTarget(item: ReturnType<typeof launchSubject>, view: TrackerFleetView) {
	const harness =
		trackerFleetNodes.includes(view.machines.store.node) && trackerHarnessLaunchHost(item);
	if (harness) return harness;
	if (item.repo) {
		const node = view.machines.store.node;
		return trackerLaunchHostAllowed(item, node) ? node : undefined;
	}
	return trackerDesktopLaunchHost(item) ?? trackerLaunchPlacement(item, view)?.node;
}

function launchSubject(fields: Parameters<PlanLaunch>[0]) {
	const text = (value: unknown) => (typeof value === 'string' ? value : null);
	const { title, notes, project, agent, model, repo, computer, sensitive } = fields;
	return {
		title: text(title),
		notes: text(notes),
		project: text(project),
		agent: text(agent),
		model: text(model),
		repo: text(repo),
		computer: text(computer),
		sensitive: Boolean(sensitive)
	};
}
