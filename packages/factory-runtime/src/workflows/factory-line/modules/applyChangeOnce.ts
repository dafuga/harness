// @harness-uid u_applyonce01
import { z } from 'zod';
import type {
	ApplyOnceResult,
	ApplyOnceSettings,
	Change,
	ChangeStore,
	Transition
} from './applyChangeOnce.types';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({
	revision: z.enum(['required', 'none']),
	journalPrefix: z.string(),
	fence: z.boolean()
});

/** A change is saved once: a repeat gets the first answer and writes nothing. */
export function applyChangeOnce(settings: ApplyOnceSettings) {
	const { revision, journalPrefix, fence } = moduleSettings('apply-change-once', schema, settings);
	return <S, P, A, W>(
		change: Change<P>,
		store: ChangeStore<S, A>,
		transition: Transition<S, P, A, W>
	): ApplyOnceResult<S, A, W> => {
		const key = journalPrefix + change.id;
		try {
			const prior = store.find(key);
			if (prior)
				return prior.hash === change.hash
					? { applied: false, reason: 'duplicate', answer: prior.answer }
					: { applied: false, reason: 'id-reused' };
			const current = store.read();
			if (revision === 'required' && change.expectedRevision !== current.revision)
				return { applied: false, reason: 'stale-revision' };
			const next = transition(current.state, change.payload);
			if (!next.ok) return { applied: false, reason: 'refused', why: next.why };
			const written = store.write({
				state: next.state,
				key,
				hash: change.hash,
				answer: next.answer,
				...(fence && { expected: current.revision })
			});
			return written
				? { applied: true, state: next.state, revision: written.revision, answer: next.answer }
				: { applied: false, reason: 'stale-revision' };
		} catch (cause) {
			return { applied: false, reason: 'unconfirmed', cause };
		}
	};
}
