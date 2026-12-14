// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchSnapshot,
	TrackerDispatchPolicy,
	TrackerLaunchPick,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { hasExplicitModel } from '../../../utils/agents-providers/trackerExplicitModel';
import { retryRung } from './runGiveUp';
import { failRun, finishRun } from './runReceipt';
import { skip } from './launchEligibility';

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
	const isFallback = run.reason?.startsWith('fallback:') && !hasExplicitModel(item);
	const redirected = isFallback
		? fallbackRedirect(item, run, policy)
		: (policy.redirectPick?.(item, run) ?? reroutedRetry(item, run, runs, policy));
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

function fallbackRedirect(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt & { cli: TrackerLaunchPick['rung']['cli'] },
	policy: TrackerDispatchPolicy
) {
	const fresh = policy.redirectPick?.(item, run);
	// A queued Sol can move to Sonnet if quota runs out while waiting. A Sonnet
	// fallback stays Sonnet even if Codex becomes available before it starts.
	return fresh?.reason.includes('fallback:') && run.cli === 'codex' && fresh.rung.cli === 'gemini'
		? { ...fresh, reason: fresh.reason.slice(fresh.reason.indexOf('fallback:')) }
		: null;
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
	const rung = retryRung(item, prior, policy, prior.started_at === null);
	if (!rung || (rung.model === run.model && (rung.effort ?? null) === run.effort)) return null;
	return { rung, reason: `${run.model} replaced; current routing at dispatch` };
}

export function museAdmissionFallback(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	reason: string,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	if (
		run.cli !== 'muse' ||
		!snapshot.item ||
		!/^Muse (?:budget reading|monthly budget)|^This host needs native Muse Code/i.test(reason)
	)
		return skip('held', reason);
	const failure = { outcome: 'rejected' as const, reason, startup: true };
	const finished = finishRun(run, { ...failure, now: clock.now });
	if (!clock.policy.mapFallback?.(snapshot.item, finished)) return skip('held', reason);
	return failRun({ ...snapshot, nextRunId: snapshot.nextRunId + 1 }, run, failure, clock);
}
