// @harness-uid u_uuymk5y5m6
import type { TrackerItemSnapshot } from '../../utils/projects-sessions/planTrackerItemMutation.types';

/** @pure The unanswered question on an item, including one still under review; null when none. */
export function trackerOpenDecision(item: TrackerItemSnapshot) {
	if (item.chief_review) {
		const { fields } = JSON.parse(item.chief_review) as { fields: Record<string, unknown> };
		if (fields.needs_daniel) return { question: String(fields.question ?? '') };
	}
	return item.needs_daniel && !item.resolved ? { question: item.question } : null;
}
