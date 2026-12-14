// @harness-uid u_bl6xl2h4a3
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export type Attempt = { firstAt: number; session: string; retriedAt?: number };
export type Deliver = NonNullable<TrackerWatchdogPort['deliver']>;
