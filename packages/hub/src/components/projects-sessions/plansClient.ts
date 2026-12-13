// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as PlansData from '../../lib/data/PlansData';

export type ReadPlansQuery = Parameters<typeof PlansData.listPlans>[2];
export type ReadPlansResult = Awaited<ReturnType<typeof PlansData.listPlans>>;
export const readPlans = (api: BrowserApi, query: ReadPlansQuery = {}): Promise<ReadPlansResult> =>
	api.get(
		'/api/plans',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
