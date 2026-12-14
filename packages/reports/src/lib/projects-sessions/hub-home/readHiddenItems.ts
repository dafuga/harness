// @harness-uid u_5jm23ukazj
import { z } from 'zod';
import type { TrackerHiddenItem } from '../../../../../../src/utils/projects-sessions/trackerHiddenItems.types';
import { getTrackerJson } from '../project-overview/trackerJsonRead';
import { TRACKER_GET_URLS } from '../project-overview/trackerReadTargets';

const readMs = 8000;
/** The same privacy list must validate on its own and alongside selected details. */
export const hiddenItems = z.array(
	z.object({ id: z.string().min(1), title: z.string().nullable(), secret: z.boolean() })
);

/**
 * The items this computer may not show or name. It fails when the Tracker cannot say, also when it
 * is too old to: without this list nothing may be answered.
 */
export async function readHiddenItems(fetcher: typeof fetch): Promise<TrackerHiddenItem[]> {
	return hiddenItems.parse(await getTrackerJson(fetcher, TRACKER_GET_URLS.hidden, readMs));
}
