// @harness-uid u_applyonce02
export interface ApplyOnceSettings {
	/** `required`: a change must name the revision it was made against. */
	revision: 'required' | 'none';
	/** Put before the change id to form the journal key. May be empty. */
	journalPrefix: string;
	/** `true`: the write only holds while the revision is still the one read. */
	fence: boolean;
}

export interface Change<P> {
	id: string;
	/** Tells a repeat of a change from another change under the same id. */
	hash: string;
	expectedRevision?: string | number;
	payload: P;
}

/** Synchronous, so the whole call can sit inside one database transaction. */
export interface ChangeStore<S, A> {
	find(key: string): { hash: string; answer: A } | undefined;
	read(): { state: S; revision: string | number };
	/** Writes the state and the journal entry together; `null` when the fence no longer holds. */
	write(change: {
		state: S;
		key: string;
		hash: string;
		answer: A;
		expected?: string | number;
	}): { revision: string | number } | null;
}

export type Transition<S, P, A, W> = (
	state: S,
	payload: P
) => { ok: true; state: S; answer: A } | { ok: false; why: W };

export type ApplyOnceResult<S, A, W> =
	| { applied: true; state: S; revision: string | number; answer: A }
	| { applied: false; reason: 'duplicate'; answer: A }
	| { applied: false; reason: 'id-reused' | 'stale-revision' }
	| { applied: false; reason: 'refused'; why: W }
	/** The store failed. Inside a transaction, throw `cause` so it rolls back. */
	| { applied: false; reason: 'unconfirmed'; cause: unknown };

/** What a conditional write found. */
export type Reservation = 'new' | 'already there';
