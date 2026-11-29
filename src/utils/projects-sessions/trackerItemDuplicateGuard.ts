// @harness-uid u_gfp6bkgz67
import { checkTrackerItem } from './checkTrackerItem';
import type { TrackerItemInput, TrackerItemValue } from './normalizeTrackerItemFields.types';
import type {
	TrackerDuplicateProbe,
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from './planTrackerItemMutation.types';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';

/** Guard new items and questions while resolving an unambiguous parent for creation. */
export function checkTrackerItemInput(
	fields: Record<string, TrackerItemValue>,
	context: TrackerItemMutationContext,
	force: unknown,
	current?: TrackerItemSnapshot
): void {
	if (current) {
		checkNewQuestion(fields, context, force, current);
		return;
	}
	const parent = matchingParent(fields.parent, context);
	if (parent) fields.parent = parent;
	const title = String(fields.title ?? '');
	const probe = { text: title, agent: fields.agent, excludeId: parent, force };
	guardTrackerDuplicate(context, probe);
	if (fields.question) {
		guardTrackerDuplicate(context, { ...probe, text: `${title} ${fields.question}` });
	}
}

function checkNewQuestion(
	fields: TrackerItemInput,
	context: TrackerItemMutationContext,
	force: unknown,
	current: TrackerItemSnapshot
): void {
	if (!fields.needs_daniel || (current.needs_daniel && !current.resolved)) return;
	const title = trackerItemValueOr(fields.title, current.title) ?? '';
	const question = trackerItemValueOr(fields.question, current.question) ?? '';
	guardTrackerDuplicate(context, {
		text: `${title} ${question}`,
		agent: trackerItemValueOr(fields.agent, current.agent),
		excludeId: current.id,
		force,
		askingDaniel: true
	});
}

function matchingParent(parent: TrackerItemValue, { candidates }: TrackerItemMutationContext) {
	if (typeof parent !== 'string' || !parent.trim()) return undefined;
	const reference = parent.trim();
	const matches = candidates.filter((row) => !row.deleted && row.id.startsWith(reference));
	return (
		matches.find(({ id }) => id === reference)?.id ??
		(matches.length === 1 ? matches[0].id : undefined)
	);
}

/** Reject a duplicate with all matches and the next available Tracker action. */
export function guardTrackerDuplicate(
	context: TrackerItemMutationContext,
	probe: TrackerDuplicateProbe
): void {
	if (probe.force || !probe.text.trim()) return;
	const matches = checkTrackerItem(context.candidates, probe.text, { ...probe, now: context.now });
	const ignored = matches.ignored[0];
	if (ignored) {
		throw trackerItemError(
			`already reported and ignored: [${ignored.id.slice(0, 6)}] ${ignored.title} (${trackerItemValueOr(ignored.ignored_reason, 'no reason given')})`,
			409,
			{ code: 'ignored_duplicate', matches: matches.ignored }
		);
	}
	const open = probe.askingDaniel
		? matches.open.filter((match) => match.needs_daniel)
		: matches.open;
	const first = open[0];
	if (!first) return;
	const ids = open.map(({ id }) => id).join(', ');
	const action = first.status === 'done' ? 'reopen' : 'note';
	throw trackerItemError(
		`Similar Tracker items: ${ids}. Use tracker ${action} ${first.id}, --parent ${first.id} for a subtask, or --new "<why different>".`,
		409,
		{ code: 'open_duplicate', matches: open }
	);
}
