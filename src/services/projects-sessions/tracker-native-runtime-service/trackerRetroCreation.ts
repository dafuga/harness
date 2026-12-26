// @harness-uid u_bl6xl2h4a3
import { artifactHandoff } from '../../../utils/projects-sessions/trackerBlockedWait';
import { randomUUID } from 'node:crypto';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { liveTmuxOwnerSession } from './trackerExpectedWait';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertKind, stallAlertWake } from './trackerStallEvents';
import type { TrackerRetroLaunch, TrackerStallEvent } from './trackerStallRetros.types';

export const retroBrief = [
	'Identify what stalled and determine the root cause from the parent item and run evidence.',
	'Explain why Tracker monitoring and Chief of Staff did not catch or resolve the stall sooner.',
	'Ship prevention through a PR, a rule in both Claude and Codex skills, or a follow-up Tracker item. Verify it and record the evidence.',
	artifactHandoff,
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

/**
 * When a parent is blocked with a hand-started live tmux owner, close any open Retro child
 * and drop active session-stall alerts for that parent so the watchdog does not re-alert.
 */
export function suppressLiveTmuxOwnerRetro(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	{ parent, event, actor }: { parent: TrackerItem; event: TrackerStallEvent; actor: string }
): boolean {
	if (event.kind !== 'blocked' || !parent.title || parent.title.startsWith('Retro: ')) return false;
	const session = liveTmuxOwnerSession(event.reason);
	if (!session || parent.deleted) return false;
	const note = `Closed automatically: parent is blocked with live tmux owner ${session}.`;
	const openRetros = items
		.list({ parent: parent.id, status: 'all', limit: -1 })
		.filter(
			({ title, status, deleted }) =>
				title?.startsWith('Retro: ') && !deleted && status !== 'done' && status !== 'ignored'
		);
	for (const retro of openRetros) {
		store.commitLocal(() => ({
			result: undefined,
			operation: { itemId: retro.id, fields: { status: 'done', auto: null, 'note+': note }, actor }
		}));
	}
	clearStallAlerts(store, parent.id);
	return true;
}

function clearStallAlerts(store: TrackerPersistenceService, parentId: string): void {
	const alerts = readWatchdogAlerts(store);
	const retained = Object.entries(alerts).filter(
		([, alert]) => alert.item_id !== parentId || alert.kind !== stallAlertKind
	);
	if (retained.length !== Object.keys(alerts).length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
}
