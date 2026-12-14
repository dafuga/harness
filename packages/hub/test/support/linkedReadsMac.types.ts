import type { parseTasksBoard } from '../../src/routes/api/hub-home/linkedReadPayload';

/** One item as the Tracker lists it. */
export type Row = Record<string, unknown>;

export type Board = NonNullable<ReturnType<typeof parseTasksBoard>>;
