// @harness-uid u_vqnqshfas2
import type { TrackerNotificationState } from './notificationState.types';

/** The part of the notification state that holds outbox rows and settled history. */
export type OutboxState = Pick<TrackerNotificationState, 'outbox' | 'settledOutbox'>;
