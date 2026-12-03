import type { PlanLaunch } from './placeTrackerAutoLaunch.types';
// @harness-uid u_jey45slspx
import { trackerPinnedLaunchHost, trackerLaunchPlacement } from './trackerLaunchPlacement';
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
		if (!placed) return plan(fields, current, source);
		const planned = plan({ ...fields, computer: placed.node }, current, source);
		if (!placed.why) return planned;
		const note = `auto-launch: assigned to ${placed.node} (${placed.why})`;
		return { ...planned, 'note+': [planned['note+'], note].filter(Boolean).join('\n') };
	};
}

function automaticLaunchTarget(
	fields: Parameters<PlanLaunch>[0],
	current: Parameters<PlanLaunch>[1],
	view: TrackerFleetView
): { node: string; why?: string } | undefined {
	const queued = current?.auto ? (current.launch_target ?? current.computer) : undefined;
	if (queued !== undefined && queued !== null) return { node: queued };
	const item = launchSubject({ ...current, ...fields });
	if (item.repo) return undefined;
	const placed = trackerLaunchPlacement(item, view);
	const pinned = trackerPinnedLaunchHost(item);
	return placed ?? (pinned ? { node: pinned } : undefined);
}

function launchSubject(fields: Parameters<PlanLaunch>[0]) {
	const text = (value: unknown) => (typeof value === 'string' ? value : null);
	const { title, notes, project, agent, model, repo, sensitive } = fields;
	return {
		title: text(title),
		notes: text(notes),
		adapter_instructions: text(fields.adapter_instructions),
		explicit_model: text(fields.explicit_model),
		task_type: text(fields.task_type),
		project: text(project),
		agent: text(agent),
		model: text(model),
		repo: text(repo),
		sensitive: Boolean(sensitive)
	};
}
