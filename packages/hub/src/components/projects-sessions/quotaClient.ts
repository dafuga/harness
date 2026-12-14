import type { BrowserApi } from '../../utils/browserApi';
import type { ReadQuotaResult } from '../../lib/data/QuotaData';

export type { ReadQuotaResult };

export const readQuota = (api: BrowserApi): Promise<ReadQuotaResult> =>
	api.get<ReadQuotaResult>('/api/status/quota');
