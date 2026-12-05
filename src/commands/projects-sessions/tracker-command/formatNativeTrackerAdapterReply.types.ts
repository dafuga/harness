// @harness-uid u_r7qgepnoax
import type { TrackerAdapterPollResult } from '../../../services/projects-sessions/TrackerAdapterPollService.types';

export type PolledAdapter = Extract<TrackerAdapterPollResult, { status: 'polled' }>;
