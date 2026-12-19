import { afterEach, expect, it, vi } from 'vitest';
import { runReviewedAsksTick } from '../src/lib/projects-sessions/reviews-drafts/reviewsDraftsRoutes';
import { b4ReviewsDraftsFixture } from './support/b4ReviewsDraftsFixture';

const startAt = Date.parse('2026-07-15T20:59:59Z');
const fields = {
	question: 'Release this version?',
	needs_daniel: 1,
	resolved: 0,
	confirm: 'deploy'
};
const approved = {
	mode: 'approved',
	generation: 'g1',
	at: startAt,
	actor: 'Chief of Staff',
	fields
};
const id = 'item000001';
const closers: Array<() => void> = [];
function fixture() {
	const fx = b4ReviewsDraftsFixture({ mock: true, startAt });
	closers.push(fx.close);
	return { ...fx, holder: 'reviews-worker' };
}
afterEach(() => {
	vi.restoreAllMocks();
	while (closers.length) closers.pop()?.();
});

it('publishes a scoped approved decision once and preserves confirmation', () => {
	const fx = fixture();
	fx.seedItem(id, { chief_review: JSON.stringify(approved) });
	expect(runReviewedAsksTick(fx).published).toMatchObject([
		{ itemId: id, opId: 'review-publish:item000001:g1' }
	]);
	const row = fx.sql.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', id).one();
	expect(JSON.parse(row.state)).toMatchObject({ ...fields, chief_review: null });
	expect(runReviewedAsksTick(fx).published).toEqual([]);
});

it('rejects untrusted verdicts and non-decision writes without touching the journal', () => {
	const fx = fixture();
	const changes = [
		{ mode: 'review' },
		{ mode: 'chief-only' },
		{ mode: 'unknown' },
		{ actor: 'agent' },
		{ generation: '' },
		{ at: 'invalid' },
		{ fields: { ...fields, question: '  ' } },
		{ fields: { ...fields, question: 'For Chief of Staff: tool question' } },
		{ fields: { ...fields, status: 'done' } },
		{ fields: { ...fields, needs_daniel: 0 } },
		{ fields: { ...fields, resolved: 1 } }
	];
	changes.forEach((change, i) =>
		fx.seedItem('item' + i, { chief_review: { ...approved, ...change } })
	);
	fx.seedItem(id, { chief_review: approved, chief_review_pending: true });
	const seq = fx.store.maxSeq();
	const result = runReviewedAsksTick(fx);
	expect(result.published).toEqual([]);
	expect(result.rejected).toHaveLength(changes.length + 1);
	expect(fx.store.maxSeq()).toBe(seq);
});

it('denies a missing job identity before scanning questions', () => {
	const fx = fixture();
	const read = vi.spyOn(fx.sql, 'exec');
	expect(runReviewedAsksTick({ ...fx, holder: ' ' }).skipped).toBe('fence-denied');
	expect(read.mock.calls.some(([sql]) => sql.includes('FROM items'))).toBe(false);
});

it('rechecks quiet hours when a batch crosses 22:00 Lisbon', () => {
	const fx = fixture();
	fx.seedItem(id, { chief_review: approved });
	const now = vi
		.fn()
		.mockReturnValueOnce(startAt)
		.mockReturnValue(startAt + 1000);
	expect(runReviewedAsksTick({ ...fx, now }).published).toEqual([]);
	fx.setTime(Date.parse('2026-07-16T07:00:00Z'));
	expect(runReviewedAsksTick(fx).published).toHaveLength(1);
});

it('requires projected fields and clocks even when the store reports an applied operation', () => {
	const fx = fixture();
	fx.seedItem(id, { chief_review: approved });
	const apply = vi.spyOn(fx.store, 'applyOps').mockReturnValue(1);
	expect(runReviewedAsksTick(fx)).toMatchObject({
		published: [],
		rejected: [{ itemId: id, reason: 'changed' }]
	});
	expect(apply).toHaveBeenCalledOnce();
});
