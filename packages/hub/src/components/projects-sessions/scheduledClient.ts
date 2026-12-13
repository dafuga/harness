// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as ScheduledData from '../../lib/data/ScheduledData';

export type ReadScheduledQuery = Parameters<typeof ScheduledData.listScheduled>[2];
export type ReadScheduledResult = Awaited<ReturnType<typeof ScheduledData.listScheduled>>;
export const readScheduled = (
	api: BrowserApi,
	query: ReadScheduledQuery = {}
): Promise<ReadScheduledResult> =>
	api.get('/api/scheduled', {
		cursor: query.cursor,
		limit: query.limit === undefined ? undefined : String(query.limit),
		source: query.source
	});
