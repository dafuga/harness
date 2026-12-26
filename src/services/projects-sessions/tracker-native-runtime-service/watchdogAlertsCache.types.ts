// @harness-uid u_bl6xl2h4a3
import type { z } from 'zod';
import type { trackerWatchdogAlerts } from './trackerHostWatchdogSchema';

export type AlertMap = z.infer<typeof trackerWatchdogAlerts>;

export interface CachedAlerts {
	raw: string | null;
	alerts: AlertMap;
}

export interface AlertBatch {
	depth: number;
	entry?: CachedAlerts;
}
