// @harness-uid u_hezdsups2x
// @harness-uid u_hmarea01ct
import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type {
	IncludedTrackerItem,
	TrackerItemRecord
} from '../project-overview/projectOverviewTracker.types';
import type { HubArea } from './hubScope.types';

/** @pure Personal and family agents are personal. Every other agent, and no agent at all, is work. */
export function homeItemArea(agent: string | null | undefined): HubArea {
	return trackerPersonalAgent(agent) ? 'personal' : 'work';
}

/**
 * @pure An item the owner's own Home may describe. Keeps personal items alongside work items
 * because Home is answered only to its owner; deleted, sensitive and ignored records stay out.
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
