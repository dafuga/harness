// @harness-uid u_4pgfvaopdt
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';
import type {
	TrackerItemMutationContext,
	TrackerItemChange,
	TrackerItemSnapshot
} from './planTrackerItemMutation.types';
import { trackerIsoTime } from './normalizeTrackerDue';
import { trackerItemValueOr } from './trackerItemValueOr';
import { trackerOpenDecision } from '../../helpers/projects-sessions/trackerOpenDecision';

export function trackerResolveItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	const block = resolvedBlock(item, body);
	return {
		fields: {
			...(item.next_step ? {} : { resolved: 1, needs_daniel: 0 }),
			answered_at: trackerIsoTime(context.now),
			answered_by: trackerItemValueOr(body.by, 'daniel'),
			...(body.answer ? { answer: body.answer } : {}),
			...block.fields,
			...(body.done ? { status: 'done' } : {})
		},
		...(block.appendNote && { appendNote: block.appendNote })
	};
}

/**
 * Only an answer to an open question releases a block; an agent's own block asked nothing.
 * Re-stamping the block after the answer records "keep waiting": nothing relaunches.
 */
function resolvedBlock(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemChange {
	if (item.status !== 'blocked' || body.done) return { fields: {} };
	const asked = Boolean(trackerOpenDecision(item));
	if (asked && !body.keep_blocked) return { fields: {} };
	return {
		fields: { status: 'blocked' },
		...(!asked && { appendNote: 'no open question: the item stays blocked' })
	};
}
