import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerAskTransitions } from '../../src/utils/projects-sessions/trackerAskTransitions';
import type { Failure } from './function.projects-sessions-tracker-ask-transitions.test.types';

const unitId = 'function.projects-sessions-tracker-ask-transitions';
const symbol = 'trackerAskTransitions';
const evidence = 'examples-cases';
const stamp = '2026-07-01T23:30:00.000Z';
const ctx = { node: 'n', now: Date.parse(stamp), candidates: [] } as never;

function askItem(overrides: Record<string, unknown> = {}): never {
	return {
		id: 'item-fixture',
		title: 'T',
		status: 'open',
		needs_daniel: 1,
		resolved: 0,
		question: 'Which?',
		options: '[{"label":"A","effect":""},{"label":"B","effect":""}]',
		...overrides
	} as never;
}

function failureOf(run: () => unknown): Failure | null {
	try {
		run();
		return null;
	} catch (error) {
		const failed = error as Error & { status?: number };
		return { message: failed.message, status: failed.status };
	}
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

test('tapping an option records its label and number', () => {
	const item = askItem();
	const change = trackerAskTransitions.answer(item, { option: 2 }, ctx);
	const expected = {
		fields: {
			resolved: 1,
			needs_daniel: 0,
			answered_at: stamp,
			answered_by: 'daniel',
			answer: 'B',
			answer_option: '2'
		},
		appendNote: 'answered with option 2: B'
	};
	expect(change).toEqual(expected);
	record('tap-option', [
		{ name: 'tap option 2 of a two-option ask', input: { option: 2 }, output: expected }
	]);
});

test('a confirm ask refuses an unconfirmed tap', () => {
	const item = askItem({ confirm: 'deploy' });
	const refused = failureOf(() => trackerAskTransitions.answer(item, { option: 1 }, ctx));
	expect(refused).toEqual({ message: 'this deploy ask needs a confirm step', status: 409 });
	const confirmed = trackerAskTransitions.answer(item, { option: 1, confirmed: true }, ctx);
	expect(confirmed.fields.answer).toBe('A');
	const stringConfirm = failureOf(() =>
		trackerAskTransitions.answer(item, { option: 1, confirmed: 'true' }, ctx)
	);
	expect(stringConfirm?.message).toBe('this deploy ask needs a confirm step');
	record('confirm-required', [
		{ name: 'unconfirmed tap is refused', input: { option: 1 }, error: refused?.message },
		{
			name: 'confirmed tap answers with option label',
			input: { option: 1, confirmed: true },
			output: { answer: confirmed.fields.answer }
		},
		{
			name: 'string confirmed is still refused',
			input: { option: 1, confirmed: 'true' },
			error: stringConfirm?.message
		}
	]);
});

test('a written answer clears an earlier option choice and needs text', () => {
	const item = askItem({ answer_option: '1' });
	const written = trackerAskTransitions.answer(item, { answer: 'custom' }, ctx);
	const expected = {
		resolved: 1,
		needs_daniel: 0,
		answered_at: stamp,
		answered_by: 'daniel',
		answer: 'custom',
		answer_option: null
	};
	expect(written.fields).toEqual(expected);
	const empty = failureOf(() => trackerAskTransitions.answer(item, {}, ctx));
	expect(empty?.message).toBe('answer text required');
	const screenshot = failureOf(() =>
		trackerAskTransitions.answer(item, { option: 1, review_screenshot: 'x' }, ctx)
	);
	expect(screenshot?.message).toBe('A screenshot goes with a written request for changes');
	record('free-text', [
		{ name: 'written answer clears option', input: { answer: 'custom' }, output: written.fields },
		{ name: 'empty answer is refused', input: {}, error: empty?.message },
		{
			name: 'screenshot on an option tap is refused',
			input: { option: 1, review_screenshot: 'x' },
			error: screenshot?.message
		}
	]);
});

test('delivery review votes must match the current version and need a comment to request changes', () => {
	const item = askItem({ question: 'Review the design (abcdef012345)?' });
	const needsComment = failureOf(() => trackerAskTransitions.answer(item, { option: 2 }, ctx));
	expect(needsComment).toEqual({
		message: 'Include a comment when requesting changes',
		status: 409
	});
	const changedMessage = 'The delivery review changed. Open the latest version before voting.';
	const stale = failureOf(() =>
		trackerAskTransitions.answer(
			item,
			{ option: 1, review_question: 'Review the design (000000000000)?' },
			ctx
		)
	);
	expect(stale).toEqual({ message: changedMessage, status: 409 });
	const resolvedItem = askItem({
		question: 'Review the design (abcdef012345)?',
		resolved: 1
	});
	const resolved = failureOf(() =>
		trackerAskTransitions.answer(
			resolvedItem,
			{ option: 1, review_question: 'Review the design (abcdef012345)?' },
			ctx
		)
	);
	expect(resolved).toEqual({ message: changedMessage, status: 409 });
	record('delivery-review-guards', [
		{ name: 'request changes without comment', input: { option: 2 }, error: needsComment?.message },
		{
			name: 'vote for an older review version',
			input: { option: 1, review_question: 'Review the design (000000000000)?' },
			error: stale?.message
		},
		{
			name: 'vote on an already resolved review',
			input: { option: 1, review_question: 'Review the design (abcdef012345)?' },
			error: resolved?.message
		}
	]);
});

test('a replacement question clears the previous choices and attachments', () => {
	const item = askItem({
		options: '[]',
		confirm: 'deploy',
		attachments: '[]',
		answer_option: '1'
	});
	const cleared = trackerAskTransitions.choiceFields(item, { question: 'New?' });
	const expected = {
		options: null,
		confirm: null,
		attachments: null,
		attachment_docs: null,
		answer_option: null
	};
	expect(cleared).toEqual(expected);
	expect(trackerAskTransitions.choiceFields({ id: 'i' } as never, {})).toEqual({});
	expect(trackerAskTransitions.choiceFields({ id: 'i' } as never, { question: 'New?' })).toEqual(
		{}
	);
	record('new-question-clears-old-ask', [
		{ name: 'replacement question clears ask', input: { question: 'New?' }, output: cleared },
		{ name: 'empty body writes nothing', input: {}, output: {} },
		{ name: 'plain item question writes nothing', input: { question: 'New?' }, output: {} }
	]);
});

test('new options store choices, a null confirm and reset old attachments', () => {
	const plain = trackerAskTransitions.choiceFields({ id: 'i' } as never, { options: 'o' });
	expect(plain).toStrictEqual({ options: 'o', confirm: null });
	const withAttachments = trackerAskTransitions.choiceFields(
		{ id: 'i', attachments: '[]' } as never,
		{ options: 'o', confirm: 'money' }
	);
	const expected = { options: 'o', confirm: 'money', attachments: null, attachment_docs: null };
	expect(withAttachments).toEqual(expected);
	expect(trackerAskTransitions.cleared({ id: 'i' } as never)).toEqual({});
	record('new-options-stored', [
		{ name: 'options without confirm store null confirm', input: { options: 'o' }, output: plain },
		{
			name: 'options with money confirm reset attachments',
			input: { options: 'o', confirm: 'money' },
			output: withAttachments
		},
		{ name: 'clearing a plain item writes nothing', input: {}, output: {} }
	]);
});
