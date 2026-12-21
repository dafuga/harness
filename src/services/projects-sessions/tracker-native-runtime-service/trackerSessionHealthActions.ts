// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerProviderHold } from './trackerProviderHolds';
import { blockMissingItem, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { flagRecoveryError } from './trackerSessionRecovery';
import type {
	TrackerSessionHealthIssue,
	TrackerWatchdogLaunch
} from './trackerSessionHealth.types';

export function resolveRecoveryHold(
	store: TrackerPersistenceService,
	{
		item,
		candidate,
		launch
	}: { item?: TrackerItem; candidate?: TrackerItem; launch?: TrackerWatchdogLaunch },
	issue: TrackerSessionHealthIssue,
	now: number
) {
	if (!item) return false;
	if (issue.blockReason) {
		blockMissingItem(store, { item, candidate, reason: issue.blockReason });
		if (issue.unbound) recordUnboundStartAlert(store, item, issue, now);
		return true;
	}
	if (!launch || item.launch_source !== 'recovery' || issue.kind !== 'launch-stuck') return false;
	if (recoveryProviderHold(store, item.id, now)) return false;
	flagRecoveryError(store, item, now, issue.reason);
	return true;
}

/**
 * An item started without a run, brief, or session binding cannot be relaunched, so say so to
 * Chief of Staff once, with the fix, instead of leaving only the blocked note behind.
 */
function recordUnboundStartAlert(
	store: TrackerPersistenceService,
	item: TrackerItem,
	issue: TrackerSessionHealthIssue,
	now: number
) {
	const reason =
		`Tracker recovery: item ${item.id} is in progress without a managed run, a launch brief, or a recorded manual session, so it cannot be relaunched. Owner: Chief of Staff. ` +
		`Add a brief with \`tracker note ${item.id} "<resume brief>"\` or bind the working session, then unblock and start it again.`;
	recordWatchdogAlert(
		store,
		{ itemId: item.id, kind: 'unbound-start', reason, identity: issue.identity },
		now
	);
}

/** A relaunch waiting for its provider is held, not stuck. */
function recoveryProviderHold(store: TrackerPersistenceService, itemId: string, now: number) {
	const latest = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.filter(({ node }) => node === store.node)
		.at(-1);
	return latest ? trackerProviderHold(store, latest.cli, now) : null;
}

export function noteRecoveryProgress(
	store: TrackerPersistenceService,
	issue: TrackerSessionHealthIssue,
	progress: string
) {
	const key = `watchdog_missing_progress:${issue.item_id}`;
	const identity = `${issue.identity}:${progress}`;
	if (store.getMeta(key) === identity) return;
	store.appendLocal(
		{
			itemId: issue.item_id,
			actor: 'Tracker',
			fields: { 'note+': `watchdog recovery: ${progress}` }
		},
		() => store.writeMeta({ [key]: identity })
	);
}

export function healthKey(issue: TrackerSessionHealthIssue): string {
	if (issue.kind === 'orphan' || issue.kind === 'finished')
		return `${issue.item_id}:${issue.kind}:${issue.session}`;
	return `${issue.item_id}:${issue.kind}`;
}
