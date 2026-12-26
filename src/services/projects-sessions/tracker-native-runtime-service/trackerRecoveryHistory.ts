// @harness-uid u_bl6xl2h4a3
import { trackerResourceHoldPrefix } from '../../../utils/projects-sessions/trackerHostResourceHold';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerHostCapacityHold } from './trackerHostAdmission';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerLaunchRung } from '../../agents-providers/TrackerDispatcherService.types';
import { trackerEmberModel } from '../../../utils/agents-providers/parseTrackerModelSpec';
import { handLaunchNode, handLaunchSelection } from './trackerHandLaunchSelection';
import { recoveryGrace } from '../watchdog-recovery-service/watchdogRecoverySessions';
import {
	finalReportHold,
	trackerEligibilityAt,
	trackerFlagBlocksRecovery
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerRecoveryState } from './trackerSessionRecovery.types';
import { crashedRun, hasContextCheckpoint, lostWithoutHandoff } from './trackerItemModelEvidence';

export const maxRecoveryAttempts = 3;
export const emptyRecoveryState: TrackerRecoveryState = {
	token: null,
	requestedAt: 0,
	retryAt: 0,
	failures: []
};

export function recoveryBudget(
	store: TrackerPersistenceService,
	{ key, latest, item }: { key: string; latest?: TrackerListedRun; item: TrackerItem }
): TrackerRecoveryState {
	const stored = JSON.parse(store.getMeta(key) ?? 'null') as TrackerRecoveryState | null;
	const exhausted = stored?.failures.length === maxRecoveryAttempts;
	// Unblocking the held item is how Chief of Staff allows another attempt.
	const cleared = item.status !== 'blocked';
	if (!stored || (exhausted && cleared) || resetBudget(stored, latest, item))
		return emptyRecoveryState;
	return {
		...stored,
		failures: stored.failures.filter((reason) => !hostWait(reason) && !dueWait(reason))
	};
}

/** A busy or short computer delays recovery without spending a relaunch attempt. */
export function hostWait(reason: string) {
	return reason === trackerHostCapacityHold || reason.startsWith(trackerResourceHoldPrefix);
}

/** Dispatcher rejections that only mean the item's eligibility time has not arrived yet. */
export function dueWait(reason: string) {
	return (
		reason === 'item is not due' ||
		reason === 'item start date is in the future' ||
		reason === 'item is parked'
	);
}

/** Next instant automatic recovery may submit, or null when the item is already eligible. */
export function recoveryEligibleAt(
	item: TrackerItem,
	now: number,
	continuing = false
): number | null {
	return trackerEligibilityAt(
		{
			due: continuing ? null : item.due,
			start: item.start,
			parkedUntil: Date.parse(item.parked_until ?? '') || null
		},
		now
	);
}

/** A started run on this computer may continue before its due time, as the dispatcher allows. */
export function continuesStartedWork(history: readonly TrackerListedRun[], node: string) {
	return history.some((run) => run.node === node && run.started_at != null);
}

/** A stored date the dispatcher can never reach, so waiting for it would never end. */
export function unreadableDate(item: TrackerItem, continuing: boolean): string | null {
	const dates = [
		['start', item.start],
		['parked until', item.parked_until],
		['due', continuing ? null : item.due]
	] as const;
	const bad = dates.find(([, value]) => value && !readableDate(value));
	return bad ? `The ${bad[0]} date "${bad[1]}" cannot be read. Set a valid date.` : null;
}

/** Date.parse rolls a day such as 30 February into the next month, so compare the day back. */
function readableDate(value: string): boolean {
	if (!Number.isFinite(Date.parse(value))) return false;
	const day = /^\s*(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
	return !day || new Date(Date.parse(day) || 0).toISOString().startsWith(day);
}

function resetBudget(
	state: TrackerRecoveryState | null,
	run: TrackerListedRun | undefined,
	item: TrackerItem
) {
	if (!state) return false;
	if (run?.queued_at == null || run.queued_at < state.requestedAt) return false;
	if (run.auto_token !== (state.token ?? state.lastToken)) return run.queued_at > state.requestedAt;
	return settledRecoveryRun(run, item);
}

function settledRecoveryRun(run: TrackerListedRun, item: TrackerItem) {
	if (run.started_at == null || run.ended_at == null) return false;
	const start = Math.max(run.started_at, run.queued_at ?? 0);
	return run.ended_at - start >= recoveryGrace || hasContextCheckpoint(run, item.notes_log);
}

export function recoveryRung(
	run: TrackerListedRun | undefined,
	item: TrackerItem,
	node: string,
	firstRestart = false
): TrackerLaunchRung | undefined {
	const recorded = run && recordedRung(run);
	if (recorded && keepsModel(run, item, firstRestart)) return recorded;
	const fallback = handLaunchSelection(item, node);
	if (fallback && handLaunchNode(item, run?.started_at ?? 0) === node) return fallback;
	return recorded ? relaunchRung(recorded, run, item) : compatibleFallback(run, fallback);
}

// A context handoff is not a failure, and the first restart after a crash resumes the same
// conversation, so both keep the model they had. Muse execs cannot resume, so they reroute.
function keepsModel(run: TrackerListedRun, item: TrackerItem, firstRestart: boolean) {
	if (run.cli === 'muse') return false;
	const notes = item.notes_log;
	return hasContextCheckpoint(run, notes) || (firstRestart && crashedRun(run, notes));
}

function compatibleFallback(run?: TrackerListedRun, fallback?: TrackerLaunchRung) {
	return !run || run.cli === 'none' || fallback?.cli === run.cli ? fallback : undefined;
}

// A session that vanished without a handoff counts as a failed attempt. Any other relaunch
// without one is chosen again, so the ended run's model never carries over.
function relaunchRung(rung: TrackerLaunchRung, run: TrackerListedRun, item: TrackerItem) {
	return lostWithoutHandoff(run, item.notes_log)
		? climbingRung(rung, run)
		: { ...rung, reroute: true };
}

/** The model part of a relaunch note. */
export function relaunchModel(rung?: TrackerLaunchRung) {
	if (!rung) return '';
	return rung.climbFrom ? `, one rung up from ${rung.model}` : ` using ${rung.model}`;
}

function climbingRung(rung: TrackerLaunchRung, run: TrackerListedRun): TrackerLaunchRung {
	const { id: runId, node = '', kind } = run;
	const { id, cli, model, effort = null, pinned } = rung;
	const lost = { node, id: runId, rung: id, cli, model, effort, kind: kind ?? null };
	const climbFrom = { ...lost, pinned: Boolean(pinned) };
	return { ...rung, climbFrom };
}

function validRecordedModel(model: string): boolean {
	return /^[a-z0-9][a-z0-9._-]{1,79}$/i.test(model) && model !== 'unknown';
}

function recordedRung(run: TrackerListedRun): TrackerLaunchRung | undefined {
	if (!validRecordedModel(run.model)) return undefined;
	const { rung: id, cli, model, effort } = run;
	// Keep the original pin, so a later failure of an unpinned attempt can still climb.
	const pinned = Boolean(run.pinned);
	if (cli === 'codex' || cli === 'claude' || cli === 'gemini')
		return { id, cli, model, effort, pinned };
	if (cli === 'muse' && model === trackerEmberModel) return { id, cli, model, effort, pinned };
	return undefined;
}

/** Why the latest run's recorded model cannot be recovered, naming its provider and model. */
export function recoveryRefusalReason(run: TrackerListedRun): string {
	const { cli, model } = run;
	const supported = cli === 'codex' || cli === 'claude' || cli === 'gemini' || cli === 'muse';
	if (supported && !validRecordedModel(model))
		return `The prior session has no verified model (provider "${cli}", model "${model}").`;
	const emberNote =
		cli === 'muse' && validRecordedModel(model)
			? ` Only ${trackerEmberModel} is a supported Muse model.`
			: '';
	return `The prior session has an unsupported provider "${cli}" (model "${model}").${emberNote}`;
}
export function recoveryHold(
	item: TrackerItem,
	latest: TrackerListedRun | undefined,
	{ changedAt, now }: { changedAt: number; now: number }
) {
	const stored = trackerStoredSchedulingHold(item, now);
	if (item.review_status) return `Waiting on a question: ${item.review_status}`;
	if (item.needs_daniel && !item.resolved && trackerFlagBlocksRecovery(item.question))
		return item.question ?? 'Waiting on Daniel';
	if (!latest) return stored;
	if (stored) return stored;
	return previousRunHold(latest, changedAt, item.answered_at);
}

function previousRunHold(latest: TrackerListedRun, changedAt: number, answeredAt: string | null) {
	const authorized = Math.max(changedAt, Date.parse(answeredAt ?? '') || 0);
	if (latest.outcome === 'blocked' && authorized < (latest.ended_at ?? 0))
		return latest.failure_reason ?? 'The previous run was blocked';
	return finalReportHold(latest, authorized);
}

export function hasRecoveryBrief(item: TrackerItem, latest?: TrackerListedRun) {
	if (!item.title) return false;
	return (
		[item.notes, item.adapter_instructions, latest, item.auto].some(Boolean) ||
		item.notes_log.some(({ text }) => /^stopped:|\b(?:hand|manually)[ -]launched\b/i.test(text))
	);
}
