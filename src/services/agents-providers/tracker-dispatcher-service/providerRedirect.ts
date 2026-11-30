// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerLaunchPick,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { retryRung } from './runGiveUp';

/** A pick made earlier, replaced when the provider preference now rules its model out. */
export function currentPick(
	item: TrackerDispatchItem,
	pick: TrackerLaunchPick | { error: string },
	policy: TrackerDispatchPolicy
) {
	return ('error' in pick ? null : policy.redirectPick?.(item, pick.rung)) ?? pick;
}

/** A queued attempt records the model that actually starts and why it changed. */
export function retryStart<
	Run extends TrackerRunReceipt & { cli: TrackerLaunchPick['rung']['cli'] }
>(
	item: TrackerDispatchItem,
	run: Run,
	{ runs, policy }: { runs: readonly TrackerRunReceipt[]; policy: TrackerDispatchPolicy }
) {
	const { cli, model, effort, pinned } = run;
	const redirected = policy.redirectPick?.(item, run) ?? reroutedRetry(item, run, runs, policy);
	if (!redirected) return { rung: { id: run.rung, cli, model, effort, pinned }, next: run };
	const { rung, reason } = redirected;
	const next = {
		...run,
		rung: rung.id,
		cli: rung.cli,
		model: rung.model,
		effort: rung.effort ?? null,
		pinned: Boolean(rung.pinned),
		reason
	};
	return { rung, next };
}

/**
 * The pin or routing policy can change while a retry waits, so it is chosen again from the
 * attempt it follows. A resumed handoff has no such attempt and keeps its model.
 */
function reroutedRetry(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	runs: readonly TrackerRunReceipt[],
	policy: TrackerDispatchPolicy
) {
	const prior = runs.find(
		({ id, node, auto_token }) =>
			id === run.escalated_from && node === run.node && auto_token === run.auto_token
	);
	if (!prior) return null;
	const rung = retryRung(item, prior, policy, { startup: prior.started_at === null, runs });
	if (!rung || (rung.model === run.model && (rung.effort ?? null) === run.effort)) return null;
	return { rung, reason: `${run.model} replaced; current routing at dispatch` };
}
