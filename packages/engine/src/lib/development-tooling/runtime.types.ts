export type Entry = { hash: string; answer: string[] };
export type Journaled<S> = S & { journal: [string, Entry][] };
export interface Persistence<S> {
	read(): { revision: number; payload: Journaled<S> };
	commit(expected: number, payload: Journaled<S>): boolean;
}
