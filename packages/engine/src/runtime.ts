export { resource } from './store.ts';
export { assemble } from './assemble.ts';

import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';

type Entry = { hash: string; answer: string[] };
export type Journaled<S> = S & { journal: [string, Entry][] };
export interface Persistence<S> {
	read(): { revision: number; payload: Journaled<S> };
	commit(expected: number, payload: Journaled<S>): boolean;
}

// Scope an instance to one account and dataset. Persist the receipt and state in the same write.
export function revisionStore<S extends object>(
	initial: S,
	prefix: string,
	storage?: Persistence<S>
) {
	const apply = applyChangeOnce({ revision: 'required', journalPrefix: prefix, fence: true });
	let state = initial,
		revision = 0,
		journal = new Map<string, Entry>();
	function commit(
		input: { id: string; revision: number },
		transition: (previous: S) => { state: S; answer: string[] }
	) {
		if (storage) {
			const saved = storage.read();
			const { journal: prior, ...values } = saved.payload;
			journal = new Map(prior);
			state = values as S;
			revision = saved.revision;
		}
		return apply(
			{
				id: input.id,
				hash: JSON.stringify(input),
				payload: input,
				expectedRevision: input.revision
			},
			{
				read: () => ({ state, revision }),
				find: (k) => journal.get(k),
				write: (next) => {
					if (next.expected !== revision) return null;
					const pending = new Map(journal);
					pending.set(next.key, { hash: next.hash, answer: next.answer });
					if (storage && !storage.commit(revision, { ...next.state, journal: [...pending] }))
						return null;
					state = next.state;
					journal = pending;
					return { revision: ++revision };
				}
			},
			(previous) => ({ ok: true, ...transition(previous) })
		);
	}
	return { commit, snapshot: () => structuredClone({ revision, ...state }) };
}
