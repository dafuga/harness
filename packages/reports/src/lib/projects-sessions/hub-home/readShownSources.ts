import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import { readTrackerSources } from '../project-overview/projectOverviewTracker';
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { visibleTrackerItems } from './homeTrackerProjection';

/**
 * The items the Hub may show with the runs and computers behind them, for work that is live. Null
 * when this computer's Tracker could not be read.
 */
export async function readShownSources(fetcher: typeof fetch): Promise<TrackerSources | null> {
	const sources = await readTrackerSources(fetcher, true).catch(() => null);
	if (!sources) return null;
	const items = visibleTrackerItems(sources).filter((item) => !trackerPersonalAgent(item.agent));
	return { ...sources, items };
}
