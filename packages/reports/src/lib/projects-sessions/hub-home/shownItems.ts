// @harness-uid u_nu4ewtavqb
import { trackerPrivateName } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { visibleTrackerItems } from './homeTrackerProjection';

/** @pure The items the Hub may show: never a deleted, sensitive, ignored or personal one. */
export function shownItems(items: TrackerItemRecord[]): TrackerItemRecord[] {
	return visibleTrackerItems({ items }).filter(
		({ agent, project }) => !trackerPrivateName(agent) && !trackerPrivateName(project)
	);
}
