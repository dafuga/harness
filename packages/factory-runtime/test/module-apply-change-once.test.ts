import { describe, expect, it } from 'vitest';
import {
	applyChangeOnce,
	reserveChangeOnce
} from '../src/workflows/factory-line/modules/applyChangeOnce';
import type { ChangeStore } from '../src/workflows/factory-line/modules/applyChangeOnce.types';

const apply = applyChangeOnce({ revision: 'required', journalPrefix: 'n:', fence: true });
const add = (total: number, by: number) =>
	by > 0
		? { ok: true as const, state: total + by, answer: `added ${by}` }
		: { ok: false as const, why: 'not-positive' };
const change = (id: string, by: number, expectedRevision = 0) => ({
	id,
	hash: String(by),
	expectedRevision,
	payload: by
});

function memory() {
	const saved = { total: 0, revision: 0, writes: 0 };
	const journal = new Map<string, { hash: string; answer: string }>();
	const store: ChangeStore<number, string> = {
		find: (key) => journal.get(key),
		read: () => ({ state: saved.total, revision: saved.revision }),
		write: ({ state, key, hash, answer, expected }) => {
			if (expected !== undefined && expected !== saved.revision) return null;
			Object.assign(saved, { total: state, revision: saved.revision + 1 });
			saved.writes += 1;
			journal.set(key, { hash, answer });
			return { revision: saved.revision };
		}
	};
	return { saved, journal, store };
}

describe('apply-change-once', () => {
	it('applies a change and journals it under the prefix', () => {
		const { journal, store } = memory();
		expect(apply(change('a', 2), store, add)).toEqual({
			applied: true,
			state: 2,
			revision: 1,
			answer: 'added 2'
		});
		expect([...journal.keys()]).toEqual(['n:a']);
	});
	it('answers a repeat with the first answer and writes once', () => {
		const { saved, store } = memory();
		apply(change('a', 2), store, add);
		expect(apply(change('a', 2), store, add)).toEqual({
			applied: false,
			reason: 'duplicate',
			answer: 'added 2'
		});
		expect(apply(change('a', 3), store, add)).toEqual({ applied: false, reason: 'id-reused' });
		expect(saved.writes).toBe(1);
	});
	it('writes nothing for a stale or missing revision, or a refused change', () => {
		const { saved, store } = memory();
		const stale = { applied: false, reason: 'stale-revision' };
		expect(apply(change('a', 2, 4), store, add)).toEqual(stale);
		expect(apply({ id: 'a', hash: '2', payload: 2 }, store, add)).toEqual(stale);
		expect(apply(change('a', 0), store, add)).toEqual({
			applied: false,
			reason: 'refused',
			why: 'not-positive'
		});
		expect(saved.writes).toBe(0);
	});
	it('lets one of two writers win', () => {
		const { saved, store } = memory();
		const behind = { ...store, read: () => ({ state: 0, revision: 0 }) };
		apply(change('a', 2), store, add);
		expect(apply(change('b', 5), behind, add)).toEqual({
			applied: false,
			reason: 'stale-revision'
		});
		expect(saved.total).toBe(2);
	});
	it('without a revision or fence keeps the newest', () => {
		const { saved, store } = memory();
		const newest = applyChangeOnce({ revision: 'none', journalPrefix: '', fence: false });
		newest({ id: 'a', hash: '2', payload: 2 }, store, add);
		newest({ id: 'b', hash: '5', payload: 5 }, store, add);
		expect(saved.total).toBe(7);
	});
	it('is unconfirmed, never applied, when the store fails', () => {
		const { store } = memory();
		const cause = new Error('disk');
		const broken = {
			...store,
			write: () => {
				throw cause;
			}
		};
		expect(apply(change('a', 2), broken, add)).toEqual({
			applied: false,
			reason: 'unconfirmed',
			cause
		});
	});
	it('refuses missing or unknown settings when built', () => {
		expect(() => applyChangeOnce({ revision: 'none' } as never)).toThrow(
			'Invalid apply-change-once settings'
		);
	});
});

describe('apply-change-once on a conditional write', () => {
	const once = reserveChangeOnce({ journalPrefix: 'p/' });

	it('lets exactly one of two at the same moment go on', async () => {
		const taken = new Set<string>();
		const reserve = async (key: string) => {
			await Promise.resolve();
			if (taken.has(key)) return 'already there' as const;
			taken.add(key);
			return 'new' as const;
		};
		const answers = await Promise.all([once('a', reserve), once('a', reserve)]);
		expect(answers.sort()).toEqual(['already there', 'new']);
		expect([...taken]).toEqual(['p/a']);
	});
	it('never counts a failed or unclear write as new', async () => {
		const lost = new Error('write lost');
		await expect(once('a', () => Promise.reject(lost))).rejects.toBe(lost);
		for (const unclear of [undefined, null, true, {}, 'NEW'])
			expect(await once('a', async () => unclear as never)).toBe('already there');
	});
});
