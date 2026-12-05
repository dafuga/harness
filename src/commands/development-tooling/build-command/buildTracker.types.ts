// @harness-uid u_kw7hf3onif
/** Runs one tracker command and returns its output; tests pass a fake. */
export type TrackerCall = (args: string[], answers?: number[]) => Promise<string>;
