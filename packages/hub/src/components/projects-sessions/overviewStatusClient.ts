import type { BrowserApi } from '../../utils/browserApi';
import type { ReadOverviewStatusResult } from '../../lib/data/OverviewStatusData';

export type { ReadOverviewStatusResult };

export const readOverviewStatus = (api: BrowserApi): Promise<ReadOverviewStatusResult> =>
	api.get<ReadOverviewStatusResult>('/api/status/overview');
