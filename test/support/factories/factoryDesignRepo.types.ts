/** One scripted model reply: a draft (with optional cost) or a thrown error. */
export type Reply = { costUsd?: number; data: unknown } | Error;
