import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type {
	IncludedTrackerItem,
	TrackerItemRecord
} from '../project-overview/projectOverviewTracker.types';
import type { HomeArea } from './homeScope.types';

/** @pure Personal and family agents are personal. Every other agent, and no agent at all, is work. */
export function homeItemArea(agent: string | null | undefined): HomeArea {
	return trackerPersonalAgent(agent) ? 'personal' : 'work';
}

/**
 * @pure An item the owner's own Home may describe. It is the shared card rule with one
 * difference: a personal item is kept, because this Home is only ever answered to its owner.
 * Deleted, sensitive and ignored records stay out, exactly as on a shared card.
 */
export function isOwnerHomeItem(item: TrackerItemRecord): item is IncludedTrackerItem {
	return (
		!item.deleted &&
		!item.sensitive &&
		item.status !== 'ignored' &&
		typeof item.agent === 'string' &&
		item.agent.length > 0
	);
}
