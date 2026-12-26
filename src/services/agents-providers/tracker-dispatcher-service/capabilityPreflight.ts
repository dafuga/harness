// @harness-uid u_rzpjc6wqqy
import type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchDecision,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDispatchWrites,
	TrackerLaunchRung,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { importedIssueHold, importedModelHold, triageFailure } from './importedIssueAdmission';
import { canonicalNode } from './launchEligibility';
import { finishRun } from './runReceipt';

export const workerCapabilityAlertKeySuffix = 'worker-capability-preflight';

/**
 * Enforce required worker capability preflight on every dispatch, recovery, and provider fallback.
 * Missing capabilities block the item, clear launch state, and hand off to its owner once.
 */
export function gateCapabilityPreflight(
	snapshot: TrackerDispatchSnapshot,
	decision: TrackerDispatchDecision,
	policy: TrackerDispatchPolicy,
	now: number
): TrackerDispatchDecision {
	const item = snapshot.item;
	if (!item) return decision;
	const node = canonicalNode(policy.node, policy);
	if (decision.result.status === 'start')
		return gateStartDecision(snapshot, decision, { item, node, policy, now });
	if (decision.result.status === 'recorded' && decision.result.retry)
		return gateRetryDecision(decision, { item, node, policy });
	if (decision.result.status === 'requested') {
		const { intent } = decision.result;
		if (intent.source === 'automatic') {
			const reason = importedIssueHold(item);
			if (reason) return blockedDecision(item, triageFailure(item, reason), node);
		}
		if (intent.source !== 'recovery' || !intent.scheduledPick) return decision;
		const failure = workerFailure(item, intent.scheduledPick.rung, node, policy);
		return failure ? blockedDecision(item, failure, node) : decision;
	}
	return decision;
}

function gateStartDecision(
	snapshot: TrackerDispatchSnapshot,
	decision: TrackerDispatchDecision,
	{
		item,
		node,
		policy,
		now
	}: { item: TrackerDispatchItem; node: string; policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (decision.result.status !== 'start') return decision;
	const { run, selection } = decision.result;
	const rung: TrackerLaunchRung = {
		id: run.rung,
		cli: selection.provider,
		model: selection.model,
		effort: selection.intelligence || undefined
	};
	const failure = workerFailure(item, rung, node, policy);
	if (!failure) return decision;
	const prior = snapshot.runs.find((entry) => entry.node === run.node && entry.id === run.id);
	const runs = prior
		? [finishRun(prior, { outcome: 'abandoned', reason: failure.reason, now })]
		: undefined;
	return blockedDecision(item, failure, node, { runs });
}

function gateRetryDecision(
	decision: TrackerDispatchDecision,
	{ item, node, policy }: { item: TrackerDispatchItem; node: string; policy: TrackerDispatchPolicy }
): TrackerDispatchDecision {
	if (decision.result.status !== 'recorded' || !decision.result.retry) return decision;
	const { run, retry } = decision.result;
	if (retry.cli === 'none') return decision;
	const rung: TrackerLaunchRung = {
		id: retry.rung,
		cli: retry.cli,
		model: retry.model,
		effort: retry.effort ?? undefined
	};
	const failure = workerFailure(item, rung, node, policy);
	if (!failure) return decision;
	const runs = (decision.writes?.runs ?? [run]).filter(
		(entry) => !(entry.node === retry.node && entry.id === retry.id)
	);
	return {
		result: { status: 'recorded', run },
		writes: {
			...decision.writes,
			runs,
			item: blockedItemPatch(item, failure, decision.writes?.item),
			cosAlert: capabilityCosAlert(item.id, failure, node)
		}
	};
}

function workerFailure(
	item: TrackerDispatchItem,
	rung: TrackerLaunchRung,
	node: string,
	policy: TrackerDispatchPolicy
) {
	const issue = item.launch?.source === 'manual' ? null : importedIssueHold(item);
	const reason = issue ?? importedModelHold(item, rung, node, policy);
	if (reason) return triageFailure(item, reason);
	const text = [item.title, item.submittedTitle, item.brief, item.notes].join('\n');
	const local = /\b(?:local resource admission|resource[- ]queue)\b/i.test(text);
	const processes = /\b(?:process inspection|inspect (?:local )?processes|ps)\b/i.test(text);
	if (!local || !processes) return policy.preflightCapabilities?.(item, { node, rung });
	const demand = 'Required-capabilities: local-resource-admission, process-inspection';
	if (!policy.preflightCapabilities)
		return triageFailure(
			item,
			'Verify worker capabilities for local resource admission and process inspection'
		);
	return policy.preflightCapabilities(
		{ ...item, brief: [item.brief, demand].join('\n') },
		{ node, rung }
	);
}

export function blockedDecision(
	item: TrackerDispatchItem,
	failure: TrackerCapabilityPreflightFailure,
	node: string,
	{ runs }: { runs?: readonly TrackerRunReceipt[] } = {}
): TrackerDispatchDecision {
	return {
		result: { status: 'held', reason: failure.reason },
		writes: {
			...(runs && { runs }),
			item: blockedItemPatch(item, failure),
			cosAlert: capabilityCosAlert(item.id, failure, node)
		}
	};
}

function blockedItemPatch(
	_item: TrackerDispatchItem,
	failure: TrackerCapabilityPreflightFailure,
	existing?: TrackerDispatchWrites['item']
): NonNullable<TrackerDispatchWrites['item']> {
	const appendNote = [existing?.appendNote, `watchdog cos-message: ${failure.alertReason}`]
		.filter(Boolean)
		.join('\n');
	return {
		...existing,
		status: 'blocked',
		blockedReason: failure.reason,
		launch: null,
		appendNote
	};
}

function capabilityCosAlert(
	itemId: string,
	failure: TrackerCapabilityPreflightFailure,
	node: string
): NonNullable<TrackerDispatchWrites['cosAlert']> {
	return {
		kind: 'cos-message',
		key: `${itemId}:${workerCapabilityAlertKeySuffix}`,
		identity: failure.identity,
		reason: failure.alertReason,
		host: node
	};
}
