// @harness-uid u_p9missing1
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { recoveryGrace } from '../watchdog-recovery-service/watchdogRecoverySessions';
import { hasRecoveryBrief, recoveryHold } from './trackerRecoveryHistory';
import { manualLivenessMs, type ManualLiveness } from './trackerManualLiveness';
import type {
	TrackerSessionHealthIssue,
	TrackerSessionHealthSnapshot
} from './trackerSessionHealth.types';

export const sessionHealthInterval = recoveryGrace;
export const recoveryPollInterval = 60_000;

export function missingIssue(
	{ host, now, scheduleAt }: TrackerSessionHealthSnapshot,
	item: TrackerItem,
	history: readonly TrackerListedRun[],
	liveness: ManualLiveness
): TrackerSessionHealthIssue | undefined {
	const activeRun = localActiveRun(history, host);
	if (withinStartGrace(activeRun, now)) return undefined;
	const latest = activeRun ?? history.at(-1);
	const changedAt = missingChangedAt(activeRun, liveness, scheduleAt(item.id));
	const hasBrief = hasRecoveryBrief(item, latest);
	const hold = recoveryHold(item, latest, { changedAt, now });
	const aged = eligibleRecoveryAge(item, latest, now - changedAt);
	return {
		item_id: item.id,
		host,
		kind: 'missing',
		session: latest?.tmux ?? null,
		reason: missingReason({ activeRun, hasBrief, hold, liveness }),
		identity: `${latest?.id ?? 'no-run'}:${changedAt}`,
		...missingDisposition({
			localActive: Boolean(activeRun),
			aged,
			hasBrief,
			hold,
			liveness: liveness.state
		})
	};
}

function missingChangedAt(
	activeRun: TrackerListedRun | undefined,
	liveness: ManualLiveness,
	scheduledAt: number
): number {
	if (!activeRun && liveness.state === 'expired') return liveness.lastActivityAt;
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
	hold,
	liveness
}: {
	localActive: boolean;
	aged: boolean;
	hasBrief: boolean;
	hold: string | null;
	liveness: ManualLiveness['state'];
}): { recover: boolean; blockReason?: string; unbound?: boolean } {
	// Unknown manual liveness is never treated as a dead session.
	if (liveness === 'unknown') return { recover: false };
	if (localActive || !aged) return { recover: false };
	if (hold) return { recover: false, blockReason: hold };
	if (!hasBrief)
		return { recover: false, blockReason: 'No launch brief is available', unbound: true };
	return { recover: true };
}

function livenessReason(liveness: ManualLiveness): string {
	if (liveness.state === 'expired')
		return ` Manual session liveness expired: last activity ${new Date(liveness.lastActivityAt).toISOString()} (no recorded activity for over ${manualLivenessMs / 60_000} minutes).`;
	if (liveness.state === 'unknown')
		return ` Manual session liveness unknown: manual launch evidence ${
			liveness.evidenceAt ? `at ${new Date(liveness.evidenceAt).toISOString()} ` : 'recorded '
		}but no manual session activity timestamp is recorded; recovery held until liveness is known.`;
	return '';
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
	hold,
	liveness
}: {
	activeRun?: TrackerListedRun;
	hasBrief: boolean;
	hold: string | null;
	liveness: ManualLiveness;
}) {
	const suffix = livenessReason(liveness);
	if (activeRun)
		return `Tracker run #${activeRun.id} has no live tmux session. The launcher has not settled the run.${suffix}`;
	const reason = 'In-progress item has no live run or session.';
	if (hold) return reason + ` Recovery held: ${hold}.${suffix}`;
	if (!hasBrief) return reason + ` No launch brief is available.${suffix}`;
	return reason + suffix;
}
