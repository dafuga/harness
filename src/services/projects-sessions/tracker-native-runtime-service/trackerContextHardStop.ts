// @harness-uid u_flrkx4ckib
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { contextCloseKey } from './trackerContextHandoff';
import { trackerContextLimits } from './trackerHandoffTarget';
import { contextAlert } from './trackerHostWatchdogAlerts';
import { handoffRunOwnership } from './trackerHostWatchdogState';
import { isContextCheckpoint, trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import type { TrackerHandoffTarget, TrackerHardStopHost } from './trackerWatchdogContext.types';

export function pastHardContextLimit({ cli, contextLimit, pane }: TrackerHandoffTarget) {
	const { hard } = trackerContextLimits(contextLimit);
	const tokens = pane.contextTokens ?? 0;
	return contextLimit == null ? cli === 'gemini' && tokens > hard : tokens >= hard;
}

/** Stop an owned unattended run at its hard cap so Tracker can relaunch it fresh. */
export async function hardStopContextHandoff(
	host: TrackerHardStopHost,
	target: TrackerHandoffTarget,
	signal: AbortSignal
): Promise<void> {
	const { store, driver, items, now } = host;
	const { pane, id, runId, cli, contextLimit } = target;
	const tokens = pane.contextTokens ?? 0;
	if (!pastHardContextLimit(target)) {
		const { hard } = trackerContextLimits(contextLimit);
		contextAlert(
			store,
			target,
			now,
			`Non-interactive Gemini session is above the soft cap; hard stop at ${hard.toLocaleString('en-US')}.`
		);
		return;
	}
	const item = items.getStored(id);
	const ownership = hardStopOwnership(host, target, item);
	if (!ownership || !runId || !driver.close || !cli) {
		contextAlert(
			store,
			target,
			now,
			'Chief of Staff should inspect the session before it can be stopped.'
		);
		return;
	}
	await closeContextPane(host, { target, cli, runId, ownership, tokens }, signal);
}

function hardStopOwnership(
	{ store, driver, now, canRelaunch }: TrackerHardStopHost,
	{ pane, id, runId }: TrackerHandoffTarget,
	item: ReturnType<TrackerItemReadRepository['getStored']>
) {
	if (!canRelaunch || !runId || pane.attached || !driver.close) return undefined;
	if (item.status !== 'in_progress' || item.deleted || isTrackerAwaitingAnswer(item))
		return undefined;
	if (trackerStoredSchedulingHold(item, now)) return undefined;
	return handoffRunOwnership(store, { id, runId, pane });
}

function ensureHardStopCheckpoint(
	store: TrackerPersistenceService,
	item: ReturnType<TrackerItemReadRepository['getStored']>,
	{ pane, tokens }: { pane: TrackerHandoffTarget['pane']; tokens: number }
) {
	const hasCheckpoint = item.notes_log.some(
		({ node, at, text }) =>
			node === store.node && Date.parse(at) >= pane.createdAt && isContextCheckpoint(text)
	);
	if (hasCheckpoint) return;
	store.appendLocal({
		itemId: item.id,
		fields: {
			'note+': `${trackerContextCheckpointPrefix} watchdog hard-stopped session ${pane.name} at ${tokens.toLocaleString('en-US')} active context tokens; inspect worktree and git status to continue.`
		}
	});
}

async function closeContextPane(
	host: TrackerHardStopHost,
	{
		target,
		cli,
		runId,
		ownership,
		tokens
	}: {
		target: TrackerHandoffTarget;
		cli: NonNullable<TrackerHandoffTarget['cli']>;
		runId: number;
		ownership: NonNullable<ReturnType<typeof hardStopOwnership>>;
		tokens: number;
	},
	signal: AbortSignal
) {
	const { store, driver, items, now } = host;
	const { pane, id } = target;
	const key = ownership.token && contextCloseKey(ownership.token);
	const closed = await driver.close?.(
		{
			pane,
			cli,
			attempt: ownership.token,
			observed: ownership.observed,
			force: true,
			stillComplete: () => {
				const item = items.getStored(id);
				if (!pastHardContextLimit({ ...target, contextLimit: item.context_limit })) return false;
				const current = hardStopOwnership(host, target, item);
				if (
					!current ||
					current.token !== ownership.token ||
					current.observed !== ownership.observed
				)
					return false;
				ensureHardStopCheckpoint(store, item, { pane, tokens });
				if (key) store.writeMeta({ [key]: String(runId) });
				return true;
			}
		},
		signal
	);
	if (!closed && key) store.writeMeta({ [key]: '' });
	if (closed) {
		contextAlert(
			store,
			target,
			now,
			`Hard-stopped session at ${tokens.toLocaleString('en-US')} tokens. Tracker will request a fresh session.`
		);
	}
}
