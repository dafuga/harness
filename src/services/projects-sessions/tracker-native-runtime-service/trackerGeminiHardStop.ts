// @harness-uid u_flrkx4ckib
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { contextCloseKey } from './trackerContextHandoff';
import { trackerContextLimits } from './trackerHandoffTarget';
import { contextAlert } from './trackerHostWatchdogAlerts';
import { handoffRunOwnership } from './trackerHostWatchdogState';
import { isContextCheckpoint, trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import type { TrackerHandoffTarget, TrackerHardStopHost } from './trackerWatchdogContext.types';

/** Hard-stop a non-interactive Gemini (--print) run past the hard context cap so Tracker relaunches it fresh. */
export async function hardStopGeminiHandoff(
	host: TrackerHardStopHost,
	target: TrackerHandoffTarget,
	signal: AbortSignal
): Promise<boolean> {
	const { store, driver, items, now } = host;
	const { pane, id, runId } = target;
	const tokens = pane.contextTokens ?? 0;
	const { hard } = trackerContextLimits(target.contextLimit);
	if (tokens <= hard) {
		contextAlert(
			store,
			target,
			now,
			`Non-interactive Gemini session is above the soft cap; hard stop at ${hard.toLocaleString('en-US')}.`
		);
		return true;
	}
	const item = items.getStored(id);
	const ownership = geminiOwnership(host, target, item);
	if (!ownership || !runId || !driver.close) {
		contextAlert(
			store,
			target,
			now,
			'Gemini session exceeded hard cap; Chief of Staff should inspect.'
		);
		return true;
	}
	ensureHardStopCheckpoint(store, item, { pane, tokens });
	await closeGeminiPane(host, { target, runId, ownership, tokens }, signal);
	return true;
}

function geminiOwnership(
	{ store, driver, now, canRelaunch }: TrackerHardStopHost,
	{ pane, id, runId }: TrackerHandoffTarget,
	item: ReturnType<TrackerItemReadRepository['getStored']>
) {
	if (!canRelaunch || !runId || pane.attached || !driver.close) return undefined;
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
			'note+': `${trackerContextCheckpointPrefix} watchdog hard-stopped Gemini session ${pane.name} at ${tokens.toLocaleString('en-US')} active context tokens; inspect worktree and git status to continue.`
		}
	});
}

async function closeGeminiPane(
	{ store, driver, now }: TrackerHardStopHost,
	{
		target,
		runId,
		ownership,
		tokens
	}: {
		target: TrackerHandoffTarget;
		runId: number;
		ownership: NonNullable<ReturnType<typeof handoffRunOwnership>>;
		tokens: number;
	},
	signal: AbortSignal
) {
	const { pane, id } = target;
	const key = ownership.token && contextCloseKey(ownership.token);
	const closed = await driver.close?.(
		{
			pane,
			cli: 'gemini',
			attempt: ownership.token,
			observed: ownership.observed,
			force: true,
			stillComplete: () => {
				const current = handoffRunOwnership(store, { id, runId, pane });
				if (
					!current ||
					current.token !== ownership.token ||
					current.observed !== ownership.observed
				)
					return false;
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
			`Hard-stopped non-interactive Gemini session at ${tokens.toLocaleString('en-US')} tokens. Tracker will request a fresh session.`
		);
	}
}
