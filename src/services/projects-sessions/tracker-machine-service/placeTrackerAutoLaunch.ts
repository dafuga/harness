import type { PlanLaunch } from './placeTrackerAutoLaunch.types';
// @harness-uid u_jey45slspx
import { trackerDesktopLaunchHost, trackerLaunchPlacement } from './trackerLaunchPlacement';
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
		if (requested && requested !== 'auto') return plan(fields, current, source);
		const placed = automaticLaunchTarget(fields, current, view);
		return plan(placed ? { ...fields, computer: placed } : fields, current, source);
	};
}

function automaticLaunchTarget(
	fields: Parameters<PlanLaunch>[0],
	current: Parameters<PlanLaunch>[1],
	view: TrackerFleetView
) {
	const queued = current?.auto ? (current.launch_target ?? current.computer) : undefined;
	if (queued !== undefined && queued !== null) return queued;
	const item = launchSubject({ ...current, ...fields });
	if (item.repo) return undefined;
	return trackerDesktopLaunchHost(item) ?? trackerLaunchPlacement(item, view)?.node;
}

function launchSubject(fields: Parameters<PlanLaunch>[0]) {
	const text = (value: unknown) => (typeof value === 'string' ? value : null);
	const {
		title,
		notes,
		project,
		agent,
		model,
		explicit_model,
		brief,
		repo,
		sensitive,
		task_type
	} = fields;
	const combinedNotes = [text(notes), text(fields['note+'])].filter(Boolean).join('\n') || null;
	return {
		title: text(title),
		notes: combinedNotes,
		brief: text(brief),
		project: text(project),
		agent: text(agent),
		model: text(model),
		task_type: text(task_type),
		explicit_model: text(explicit_model),
		repo: text(repo),
		sensitive: Boolean(sensitive)
	};
}
