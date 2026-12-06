// @harness-uid u_rzpjc6wqqy
import { createHash } from 'node:crypto';
import type {
	TrackerDispatchDecision,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerReceiptUsage,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { attemptKey } from './launchEligibility';
import { recoveryIntent } from './recoveryIntent';
import { finishRun, recordRun } from './runReceipt';

export function finishContextHandoff(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	clock: { policy: TrackerDispatchPolicy; now: number },
	usage?: TrackerReceiptUsage
): TrackerDispatchDecision {
	const ended = finishRun(run, {
		outcome: 'abandoned',
		reason: 'Managed tmux session ended for context handoff',
		now: clock.now,
		usage
	});
	const { item } = snapshot;
	if (!item || (item.launch && item.launch.token !== run.auto_token) || run.cli === 'none')
		return recordRun(ended);

	// Retiring an owned, closed pane and queuing its successor are one journal decision.
	const key = attemptKey(run);
	const token = createHash('sha256')
		.update('context handoff:' + key)
		.digest('hex');
	const next = recoveryIntent(
		closedContextSnapshot(snapshot, { run, ended, key }),
		{
			item,
			request: {
				source: 'recovery',
				token,
				expectedAuto: item.launch?.token ?? null,
				rung: {
					id: run.rung,
					cli: run.cli,
					model: run.model,
					effort: run.effort,
					pinned: run.pinned
				}
			}
		},
		clock.policy,
		clock.now
	);
	if (next.result.status !== 'requested') return recordRun(ended);
	return {
		result: { status: 'recorded', run: ended },
		writes: { ...next.writes, runs: [...(next.writes?.runs ?? []), ended] }
	};
}

function closedContextSnapshot(
	snapshot: TrackerDispatchSnapshot,
	{ run, ended, key }: { run: TrackerRunReceipt; ended: TrackerRunReceipt; key: string }
) {
	return {
		...snapshot,
		runs: snapshot.runs.map((other) => (other === run ? ended : other)),
		activeSessionKeys: snapshot.activeSessionKeys?.filter((active) => active !== key)
	};
}
