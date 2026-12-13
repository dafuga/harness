// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as NeedsYouData from '../../lib/data/NeedsYouData';

export type ReadOpenAsksQuery = Parameters<typeof NeedsYouData.listOpenAsks>[2];
export type ReadOpenAsksResult = Awaited<ReturnType<typeof NeedsYouData.listOpenAsks>>;
export const readOpenAsks = (
	api: BrowserApi,
	query: ReadOpenAsksQuery = {}
): Promise<ReadOpenAsksResult> =>
	api.get(
		'/api/needs-you',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
