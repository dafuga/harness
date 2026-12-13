// @harness-generated operation-api-v1
import type { BrowserApi } from '../../utils/browserApi';
import type * as VaultData from '../../lib/data/VaultData';

export type ReadRequestsQuery = Parameters<typeof VaultData.listRequests>[2];
export type ReadRequestsResult = Awaited<ReturnType<typeof VaultData.listRequests>>;
export const readRequests = (
	api: BrowserApi,
	query: ReadRequestsQuery = {}
): Promise<ReadRequestsResult> =>
	api.get(
		'/api/vault/requests',
		Object.fromEntries(
			Object.entries(query ?? {}).map(([key, value]) => [
				key,
				value == null ? undefined : String(value)
			])
		)
	);
