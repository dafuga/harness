// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { recoveryGrace } from '../watchdog-recovery-service/watchdogRecoverySessions';
import { dueWait, hasRecoveryBrief, recoveryHold } from './trackerRecoveryHistory';
import { manualLivenessMs } from './trackerManualLiveness';
import type { ResolvedManualLiveness } from './trackerManualPresenceState.types';
import type {
	TrackerSessionHealthIssue,
	TrackerSessionHealthSnapshot
} from './trackerSessionHealth.types';

export const sessionHealthInterval = recoveryGrace;
export const recoveryPollInterval = 60_000;

export function missingIssue(
	{ host, now, scheduleAt }: TrackerSessionHealthSnapshot,
	item: TrackerItem,
	{
		history,
		liveness,
		computer
	}: { history: readonly TrackerListedRun[]; liveness: ResolvedManualLiveness; computer: string }
): TrackerSessionHealthIssue | undefined {
	const activeRun = localActiveRun(history, host);
	if (withinStartGrace(activeRun, now)) return undefined;
	const latest = activeRun ?? history.at(-1);
	const changedAt = missingChangedAt(activeRun, liveness, {
		now,
		scheduledAt: scheduleAt(item.id)
	});
	if (liveness.state === 'unknown')
		return isTrackerAwaitingAnswer(item) || now - changedAt < sessionHealthInterval
			? undefined
			: unknownIssue(item, liveness, { host, computer, now });
	const hasBrief = hasRecoveryBrief(item, latest);
	const hold = recoveryHold(item, latest, { changedAt, now });
	const aged = eligibleRecoveryAge(item, latest, now - changedAt);
	return {
		item_id: item.id,
		host,
		kind: 'missing',
		session: latest?.tmux ?? null,
		reason: missingReason({ activeRun, hasBrief, hold }),
		identity: `${latest?.id ?? 'no-run'}:${changedAt}`,
		...missingDisposition({ localActive: Boolean(activeRun), aged, hasBrief, hold })
	};
}

function missingChangedAt(
	activeRun: TrackerListedRun | undefined,
	liveness: ResolvedManualLiveness,
	{ now, scheduledAt }: { now: number; scheduledAt: number }
): number {
	if (liveness.state === 'stopped') return Math.max(liveness.stoppedAt, scheduledAt);
	if (liveness.state === 'unknown')
		return liveness.signalAt > now ? scheduledAt : liveness.signalAt;
	return activeRun?.started_at ?? scheduledAt;
}

function localActiveRun(history: readonly TrackerListedRun[], host: string) {
	return history
		.filter(({ node, state }) => node === host && ['running', 'verifying'].includes(state))
		.at(-1);
}

function withinStartGrace(run: TrackerListedRun | undefined, now: number) {
	return run?.started_at != null && now - run.started_at < 5 * recoveryPollInterval;
}

function missingDisposition({
	localActive,
	aged,
	hasBrief,
	hold
}: {
	localActive: boolean;
	aged: boolean;
	hasBrief: boolean;
	hold: string | null;
}): { recover: boolean; blockReason?: string; unbound?: boolean } {
	if (localActive || !aged) return { recover: false };
	// A future start or parked time is a wait that recovery reports, not a reason to block.
	if (hold && !dueWait(hold)) return { recover: false, blockReason: hold };
	if (!hasBrief)
		return { recover: false, blockReason: 'No launch brief is available', unbound: true };
	return { recover: true };
}

function unknownIssue(
	item: TrackerItem,
	liveness: Extract<ResolvedManualLiveness, { state: 'unknown' }>,
	{ host, computer, now }: { host: string; computer: string; now: number }
): TrackerSessionHealthIssue {
	const { signalAt } = liveness;
	const targetHost = liveness.host ?? computer;
	const evidence = `last start or heartbeat ${new Date(signalAt).toISOString()}, ${unknownAgeText(liveness, now)}`;
	const note = `tracker note ${item.id}`;
	const check = targetHost
		? `check the session on ${targetHost}`
		: 'its computer is not recorded, so find where the session runs and check it';
	return {
		item_id: item.id,
		host,
		kind: 'manual-liveness-unknown',
		session: liveness.session ?? null,
		recover: false,
		identity: `manual:${signalAt}`,
		reason:
			`Manual session liveness unknown (launch mode: manual desktop; ${evidence}). Nothing was relaunched or blocked. ` +
			`Chief of Staff: ${check}. If it is working, record \`${note} "session heartbeat: <doing>"\`; ` +
			`if it ended, record \`${note} "stopped: <resume brief>"\` to allow recovery.`
	};
}

function unknownAgeText(
	{ signalAt, expiresAt, skewed }: Extract<ResolvedManualLiveness, { state: 'unknown' }>,
	now: number
): string {
	if (skewed || signalAt > now) return "dated ahead of this computer's clock";
	if (expiresAt) return `expired at ${new Date(expiresAt).toISOString()}`;
	return `expired after ${manualLivenessMs / 60_000} minutes`;
}

function eligibleRecoveryAge(item: TrackerItem, latest: TrackerListedRun | undefined, age: number) {
	return (
		latest?.state === 'finished' ||
		item.launch_source === 'recovery' ||
		age >= sessionHealthInterval
	);
}

function missingReason({
	activeRun,
	hasBrief,
	hold
}: {
	activeRun?: TrackerListedRun;
	hasBrief: boolean;
	hold: string | null;
}) {
	if (activeRun)
		return `Tracker run #${activeRun.id} has no live tmux session. The launcher has not settled the run.`;
	const reason = 'In-progress item has no live run or session.';
	if (hold) return reason + ` Recovery held: ${hold}.`;
	if (!hasBrief) return reason + ' No launch brief is available.';
	return reason;
}
