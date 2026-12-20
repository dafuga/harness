// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { stallAlertKind, stallAlertWake } from './trackerStallEvents';
import type { TrackerRetroLaunch } from './trackerStallRetros.types';

export const retroBrief = [
	'Identify what stalled and determine the root cause from the parent item and run evidence.',
	'Explain why Tracker monitoring and Chief of Staff did not catch or resolve the stall sooner.',
	'Ship prevention through a PR, a rule in both Claude and Codex skills, or a follow-up Tracker item. Verify it and record the evidence.',
	'Unblock and relaunch the parent when safe. Check for an existing run, respect approvals and holds, and record the result or remaining blocker.'
].join('\n');

const retroModel = 'gpt-6.2-sol:low';

export function retroFields(
	parent: TrackerItem,
	{ itemId, now, store }: { itemId: string; now: number; store: TrackerPersistenceService },
	launch: TrackerRetroLaunch
) {
	const body = {
		title: `Retro: ${parent.title}`,
		parent: parent.id,
		owner: 'Chief of Staff',
		agent: 'harness',
		project: 'harness',
		priority: 'low',
		computer: store.node
	};
	const context = { node: store.node, now, candidates: [], launchNonce: randomUUID() };
	const { planLaunch, validateModel } = launch;
	const queued = planLaunch &&
		validateModel && {
			body: { ...body, auto: true, model: retroModel },
			context: {
				...context,
				validateModel,
				planLaunch: (fields: Parameters<typeof planLaunch>[0]) =>
					planLaunch(fields, undefined, 'automatic')
			}
		};
	if (queued) {
		try {
			return planTrackerItemMutation({ action: 'add', itemId, body: queued.body }, queued.context)
				.fields;
		} catch (error) {
			console.error('tracker: could not queue retrospective', sanitizeTrackerText(String(error)));
		}
	}
	const plan = planTrackerItemMutation({ action: 'add', itemId, body }, context);
	return { ...plan.fields, model: retroModel, explicit_model: retroModel };
}

export function writeStallAlert(
	store: TrackerPersistenceService,
	{
		itemId,
		parent,
		cause,
		reason,
		host
	}: { itemId: string; parent: TrackerItem; cause: string; reason: string; host: string },
	now: number
) {
	recordWatchdogAlert(
		store,
		{
			itemId: parent.id,
			kind: stallAlertKind,
			key: `${parent.id}:${stallAlertKind}:${cause}`,
			reason: `${reason} · Retro ${itemId.slice(0, 6)}`,
			identity: `${itemId}:${reason}`,
			host,
			localOnly: true,
			persist: () => store.writeMeta({ [stallAlertWake]: randomUUID() })
		},
		now
	);
}
