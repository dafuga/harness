// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { hasRecoveryBrief, recoveryHold } from './trackerRecoveryHistory';
import { recoveryGrace } from '../watchdog-recovery-service/watchdogRecoverySessions';
import type {
	TrackerSessionHealthIssue,
	TrackerSessionHealthSnapshot
} from './trackerSessionHealth.types';

const recoveryPollInterval = 60_000;

export function missingIssue(
	{ host, now, scheduleAt }: TrackerSessionHealthSnapshot,
	item: TrackerItem,
	history: readonly TrackerListedRun[]
): TrackerSessionHealthIssue | undefined {
	const activeRun = localActiveRun(history, host);
	if (withinStartGrace(activeRun, now)) return undefined;
	const latest = activeRun ?? history.at(-1);
	const changedAt = activeRun?.started_at ?? scheduleAt(item.id);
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
	if (hold) return { recover: false, blockReason: hold };
	if (!hasBrief)
		return { recover: false, blockReason: 'No launch brief is available', unbound: true };
	return { recover: true };
}

function eligibleRecoveryAge(item: TrackerItem, latest: TrackerListedRun | undefined, age: number) {
	return latest?.state === 'finished' || item.launch_source === 'recovery' || age >= recoveryGrace;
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
