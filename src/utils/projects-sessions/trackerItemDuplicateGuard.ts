// @harness-uid u_gfp6bkgz67
import type { TrackerItemInput, TrackerItemValue } from './normalizeTrackerItemFields.types';
import type {
	TrackerDuplicateProbe,
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from './planTrackerItemMutation.types';
import { trackerItemValueOr } from './trackerItemValueOr';

/** Build duplicate probes for an item add or new Daniel question, resolving any parent ID. */
export function trackerItemDuplicateGuard(
	fields: Record<string, TrackerItemValue>,
	context: TrackerItemMutationContext,
	force: boolean,
	current?: TrackerItemSnapshot
): { parent?: string; probes: TrackerDuplicateProbe[] } {
	if (current) {
		const probe = trackerQuestionDuplicateProbe(fields, current, force);
		return { probes: probe ? [probe] : [] };
	}
	return trackerAddDuplicateProbes(fields, context, force);
}

/** Build duplicate probes for a title and its possible question, and resolve its parent ID. */
export function trackerAddDuplicateProbes(
	fields: TrackerItemInput,
	context: TrackerItemMutationContext,
	force: boolean
): { parent: string | undefined; probes: TrackerDuplicateProbe[] } {
	const parent = matchingParent(fields.parent, context);
	const title = String(fields.title ?? '');
	const probe = { text: title, agent: fields.agent, excludeId: parent, force };
	const probes = fields.question
		? [probe, { ...probe, text: `${title} ${fields.question}` }]
		: [probe];
	return { parent, probes };
}

/** Check only other outstanding Daniel questions when an existing item gains a question. */
export function trackerQuestionDuplicateProbe(
	fields: TrackerItemInput,
	current: TrackerItemSnapshot,
	force: boolean
): TrackerDuplicateProbe | undefined {
	if (!fields.needs_daniel || (current.needs_daniel && !current.resolved)) return undefined;
	const title = trackerItemValueOr(fields.title, current.title) ?? '';
	const question = trackerItemValueOr(fields.question, current.question) ?? '';
	return {
		text: `${title} ${question}`,
		agent: trackerItemValueOr(fields.agent, current.agent),
		excludeId: current.id,
		force,
		askingDaniel: true
	};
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
