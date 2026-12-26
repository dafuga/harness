// @harness-uid u_rzpjc6wqqy
import { floorReasons } from '../../../utils/agents-providers/classifyTrackerTask';
import type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerLaunchRung
} from '../TrackerDispatcherService.types';

const githubImport = /^Read https:\/\/github\.com\/([\w.-]+)\/[\w.-]+\/issues\/\d+\b/i;
const feature =
	/\b(?:feature|enhancement|add|introduce|create|implement|enable|allow|new|move|redesign|support|build)\b/i;
const fix =
	/\b(?:fix(?:es)?|bug(?:fix)?|broken|regression|crash(?:es)?|fails?|failing|incorrect|wrong|doesn['’]t work|not working)\b/i;
const protectedWork =
	/\b(?:access|sharing|roles?|costs?|prices?|pricing|money|balances?|transactions?|revenues?|budgets?|financial)\b/i;
const modelReason = 'Select a model eligible under current policy for this issue';

export function importedIssueHold(item: TrackerDispatchItem) {
	const notes = item.notes ?? '';
	const source = githubImport.exec(notes);
	if (!source) return null;
	const author = /^Author: @([\w.-]+)$/im.exec(notes)?.[1]?.toLowerCase();
	if (author === source[1].toLowerCase() || author === 'dafuga')
		return 'Review this internally filed issue and launch it explicitly if needed';
	const title = [item.submittedTitle, item.title].join('\n');
	const labels = /^Labels: (.*)$/im.exec(notes)?.[1] ?? '';
	if (feature.test(title) || /\b(feature|enhancement)\b/i.test(labels))
		return item.prototypeApproved
			? null
			: 'Route to prototype-only planning and obtain Daniel’s approval of the current design before build';
	if (fix.test(title) || /\bbug\b/i.test(labels)) return null;
	return 'Triage this issue as a fix or a new feature before launch';
}

/** Compare the actual worker with today's unrestricted choice for sensitive work, ignoring pins. */
export function importedModelHold(
	item: TrackerDispatchItem,
	rung: TrackerLaunchRung | null,
	node: string,
	policy: TrackerDispatchPolicy
) {
	if (!githubImport.test(item.notes ?? '')) return null;
	if (!rung?.model) return modelReason;
	const title = [item.submittedTitle, item.title, item.brief].join('\n');
	if (!protectedWork.test(title) && !floorReasons({ ...item, title }).length) return null;
	if (rung.cli === 'muse' || /haiku/i.test(rung.model)) return modelReason;
	const pick = policy.pickModel(
		{ ...item, model: null, explicit_model: null, sensitive: true, task_type: 'hard' },
		node
	);
	return 'error' in pick || pick.rung.cli !== rung.cli || pick.rung.model !== rung.model
		? modelReason
		: null;
}

export function triageFailure(
	item: TrackerDispatchItem,
	action: string
): TrackerCapabilityPreflightFailure {
	const reason = `Planned hold: ${action}. Unblock ${item.id} after review.`;
	return { reason, alertReason: reason, missing: [], identity: action };
}
