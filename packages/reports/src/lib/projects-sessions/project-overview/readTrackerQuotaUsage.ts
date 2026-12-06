// @harness-uid u_2mvftfnyp2
import { z } from 'zod';
import { trackerFleetQuotaUsage } from '../../../../../../src/utils/projects-sessions/trackerQuotaUsageSchema';
import type { FleetQuotaUsageEntry } from '../../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';
import { getTrackerJson } from './trackerJsonRead';
import { TRACKER_GET_URLS } from './trackerReadTargets';

const reply = z.object({ reports: trackerFleetQuotaUsage });

/** An older Tracker has no usage route; Home is still complete without it. */
export async function readTrackerQuotaUsage(
	fetcher: typeof fetch
): Promise<FleetQuotaUsageEntry[] | undefined> {
	try {
		return reply.parse(await getTrackerJson(fetcher, TRACKER_GET_URLS.quotaUsage)).reports;
	} catch {
		return undefined;
	}
}
