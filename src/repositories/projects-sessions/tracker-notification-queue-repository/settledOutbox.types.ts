// @harness-uid u_e7x5dhawh4
import type { StoredOutbox } from './legacyQueueTables.types';

/** A stored outbox row with its key, as the settled-history queries select it. */
export type StoredOutboxRow = StoredOutbox & { queue_key: string };
