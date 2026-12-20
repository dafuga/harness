import { expect, it } from 'vitest';
import {
	DecisionsServerFactory,
	verifyDecisionReceipt
} from '../../src/lib/factories/DecisionsServerFactory.review';
import type {
	DecisionInput,
	DecisionReceipt
} from '../../src/lib/factories/DecisionsServerFactory.types';

const key = {
	actor: 'reviews-worker',
	authorizedScope: 'db-1',
	correlationId: 'gen-1',
	questionId: 'item-1'
};
const now = Date.parse('2026-07-15T12:00:00Z');
const question = { ...key, text: 'Approve this change?', submittedAt: now - 30 * 60_000 };
const chiefReview = { ...key, mode: 'approved' as const };
const input: DecisionInput = { ...key, question, chiefReview, now };

it.each([
	[{ actor: 'other' }, 'OUT_OF_SCOPE'],
	[{ authorizedScope: '*' }, 'OUT_OF_SCOPE'],
	[{ question: { ...question, authorizedScope: 'db-2' } }, 'OUT_OF_SCOPE'],
	[{ chiefReview: { ...chiefReview, questionId: 'other' } }, 'OUT_OF_SCOPE'],
	[{ chiefReview: { ...chiefReview, actor: 'other' } }, 'OUT_OF_SCOPE'],
	[{ correlationId: '' }, 'MISSING_CORRELATION_ID'],
	[{ question: { ...question, correlationId: 'other' } }, 'MISSING_CORRELATION_ID'],
	[{ chiefReview: { ...chiefReview, correlationId: 'other' } }, 'MISSING_CORRELATION_ID'],
	[{ question: { ...question, text: ' ' } }, 'EMPTY_QUESTION']
] as const)('denies mismatched or incomplete records %#', (change, error) => {
	expect(DecisionsServerFactory({ ...input, ...change })).toEqual({ error });
});

it('never infers approval or sends a held question to Daniel', () => {
	for (const mode of ['review', 'chief-only', 'away'] as const) {
		expect(DecisionsServerFactory({ ...input, chiefReview: { ...key, mode } })).toEqual({
			held: 'CHIEF_OF_STAFF_AWAY',
			alertChief: mode === 'away'
		});
	}
	for (const change of [
		{ chiefReview: null },
		{ now: NaN },
		{ chiefReview: { ...key, mode: 'away' as const, alertedAt: now } },
		{ chiefReview: { ...key, mode: 'away' as const }, now: now - 1 }
	]) {
		expect(DecisionsServerFactory({ ...input, ...change })).toEqual({
			held: 'CHIEF_OF_STAFF_AWAY',
			alertChief: false
		});
	}
});

it.each([
	['2026-07-15T20:59:59Z', true],
	['2026-07-15T21:00:00Z', false],
	['2026-07-16T06:59:59Z', false],
	['2026-07-16T07:00:00Z', true],
	['2026-12-15T22:00:00Z', false],
	['2026-12-16T08:00:00Z', true]
] as const)('uses Lisbon time at %s', (time, open) => {
	const result = DecisionsServerFactory({ ...input, now: Date.parse(time) });
	if (open) expect(result).toMatchObject({ typedIntent: { action: 'publish' } });
	else expect(result).toEqual({ held: 'QUIET_HOURS', alertChief: false });
});

it.each(['answer', 'publish'] as const)(
	'requires a positive action-specific receipt for %s',
	(action) => {
		const result = DecisionsServerFactory({
			...input,
			chiefReview:
				action === 'answer' ? { ...key, mode: 'answered', answer: 'private answer' } : chiefReview
		});
		if (!('typedIntent' in result)) throw new Error('expected intent');
		const intent = result.typedIntent;
		expect(intent).toEqual({ ...key, action, operationId: `review-${action}:item-1:gen-1` });
		const receipt: DecisionReceipt = { ...intent, trusted: true, applied: true };
		expect(verifyDecisionReceipt(intent, receipt)).toEqual({
			answered: action === 'answer',
			sentToDaniel: action === 'publish'
		});
		for (const change of [
			{ trusted: false },
			{ applied: false },
			{ trusted: undefined },
			{ actor: 'other' },
			{ authorizedScope: 'other' },
			{ questionId: 'other' },
			{ correlationId: 'other' },
			{ operationId: 'other' },
			{ action: action === 'publish' ? 'answer' : 'publish' }
		]) {
			expect(verifyDecisionReceipt(intent, { ...receipt, ...change } as DecisionReceipt)).toEqual({
				error: 'MISSING_HOST_RECEIPT'
			});
		}
		expect(verifyDecisionReceipt(intent, null)).toEqual({ error: 'MISSING_HOST_RECEIPT' });
	}
);
