import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerAskTransitions } from '../../src/utils/projects-sessions/trackerAskTransitions';
import type {
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from '../../src/utils/projects-sessions/planTrackerItemMutation.types';

const at = '2026-07-01T23:30:00.000Z';
const ctx = {
	node: 'n',
	now: Date.parse(at),
	candidates: []
} as unknown as TrackerItemMutationContext;
const twoOptions = '[{"label":"A","effect":""},{"label":"B","effect":""}]';
const answered = { resolved: 1, needs_daniel: 0, answered_at: at, answered_by: 'daniel' };

type Cases = Parameters<typeof recordExampleCases>[1];

function askItem(extra: Record<string, unknown> = {}): TrackerItemSnapshot {
	return {
		id: 'item-fixture',
		title: 'T',
		status: 'open',
		needs_daniel: 1,
		resolved: 0,
		question: 'Which?',
		options: twoOptions,
		...extra
	};
}

/** The error a transition throws, as its message and HTTP status. */
function failure(run: () => unknown): { error: string; status: number } {
	try {
		run();
	} catch (caught) {
		const { message, status } = caught as { message: string; status?: number };
		return { error: message, status: status ?? 500 };
	}
	throw new Error('expected the transition to throw');
}

function record(state: string, cases: Cases): void {
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-ask-transitions',
			symbol: 'trackerAskTransitions',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('tap-option records the tapped label and number', () => {
	const item = askItem();
	const tapped = trackerAskTransitions.answer(item, { option: 2 }, ctx);
	expect(tapped).toEqual({
		fields: { ...answered, answer: 'B', answer_option: '2' },
		appendNote: 'answered with option 2: B'
	});
	record('tap-option', [
		{ name: 'tap option 2 of a plain ask', input: { item, body: { option: 2 } }, output: tapped }
	]);
});

test('confirm-required refuses an unconfirmed tap', () => {
	const item = askItem({ confirm: 'deploy' });
	const refused = failure(() => trackerAskTransitions.answer(item, { option: 1 }, ctx));
	const confirmed = trackerAskTransitions.answer(item, { option: 1, confirmed: true }, ctx);
	const stringFlag = failure(() =>
		trackerAskTransitions.answer(item, { option: 1, confirmed: 'true' }, ctx)
	);
	expect(refused).toEqual({ error: 'this deploy ask needs a confirm step', status: 409 });
	expect(confirmed.fields.answer).toBe('A');
	expect(stringFlag).toEqual(refused);
	record('confirm-required', [
		{ name: 'unconfirmed tap is refused', input: { item, body: { option: 1 } }, error: refused },
		{
			name: 'confirmed tap records the label',
			input: { item, body: { option: 1, confirmed: true } },
			output: confirmed
		},
		{
			name: 'string confirmed flag is refused',
			input: { item, body: { option: 1, confirmed: 'true' } },
			error: stringFlag
		}
	]);
});

test('free-text clears an earlier option choice and needs text', () => {
	const item = askItem({ answer_option: '1' });
	const written = trackerAskTransitions.answer(item, { answer: 'custom' }, ctx);
	const empty = failure(() => trackerAskTransitions.answer(item, {}, ctx));
	const screenshot = failure(() =>
		trackerAskTransitions.answer(item, { option: 1, review_screenshot: 'x' }, ctx)
	);
	expect(written.fields).toEqual({ ...answered, answer: 'custom', answer_option: null });
	expect(empty.error).toBe('answer text required');
	expect(screenshot.error).toBe('A screenshot goes with a written request for changes');
	record('free-text', [
		{
			name: 'written answer clears option',
			input: { item, body: { answer: 'custom' } },
			output: written
		},
		{ name: 'empty written answer is refused', input: { item, body: {} }, error: empty },
		{
			name: 'screenshot without a change request is refused',
			input: { item, body: { option: 1, review_screenshot: 'x' } },
			error: screenshot
		}
	]);
});

test('delivery-review-guards keep votes on the current version', () => {
	const item = askItem({ question: 'Review the design (abcdef012345)?' });
	const resolved = askItem({ question: item.question, resolved: 1 });
	const needsComment = failure(() => trackerAskTransitions.answer(item, { option: 2 }, ctx));
	const staleBody = { option: 1, review_question: 'Review the design (000000000000)?' };
	const staleVersion = failure(() => trackerAskTransitions.answer(item, staleBody, ctx));
	const resolvedBody = { option: 1, review_question: resolved.question };
	const resolvedVote = failure(() => trackerAskTransitions.answer(resolved, resolvedBody, ctx));
	expect(needsComment).toEqual({ error: 'Include a comment when requesting changes', status: 409 });
	expect(staleVersion).toEqual({
		error: 'The delivery review changed. Open the latest version before voting.',
		status: 409
	});
	expect(resolvedVote).toEqual(staleVersion);
	record('delivery-review-guards', [
		{
			name: 'request changes without a comment',
			input: { item, body: { option: 2 } },
			error: needsComment
		},
		{ name: 'vote on a superseded version', input: { item, body: staleBody }, error: staleVersion },
		{
			name: 'vote on a resolved current version',
			input: { item: resolved, body: resolvedBody },
			error: resolvedVote
		}
	]);
});

test('new-question-clears-old-ask drops previous choices and attachments', () => {
	const item = askItem({
		id: 'i',
		options: '[]',
		confirm: 'deploy',
		attachments: '[]',
		answer_option: '1'
	});
	const bare = { id: 'i' } as TrackerItemSnapshot;
	const replaced = trackerAskTransitions.choiceFields(item, { question: 'New?' });
	const plain = trackerAskTransitions.choiceFields(bare, {});
	const plainQuestion = trackerAskTransitions.choiceFields(bare, { question: 'New?' });
	expect(replaced).toEqual({
		options: null,
		confirm: null,
		attachments: null,
		attachment_docs: null,
		answer_option: null
	});
	expect(plain).toEqual({});
	expect(plainQuestion).toEqual({});
	record('new-question-clears-old-ask', [
		{
			name: 'replacement question clears old ask',
			input: { item, body: { question: 'New?' } },
			output: replaced
		},
		{ name: 'empty body writes nothing', input: { item: bare, body: {} }, output: plain },
		{
			name: 'question on a plain item writes nothing',
			input: { item: bare, body: { question: 'New?' } },
			output: plainQuestion
		}
	]);
});

test('new-options-stored keeps the new choices and resets old attachments', () => {
	const bare = { id: 'i' } as TrackerItemSnapshot;
	const withAttachments = { id: 'i', attachments: '[]' } as TrackerItemSnapshot;
	const withOptions = trackerAskTransitions.choiceFields(bare, { options: 'o' });
	const reset = trackerAskTransitions.choiceFields(withAttachments, {
		options: 'o',
		confirm: 'money'
	});
	expect(withOptions).toStrictEqual({ options: 'o', confirm: null });
	expect(reset).toEqual({
		options: 'o',
		confirm: 'money',
		attachments: null,
		attachment_docs: null
	});
	const cleared = trackerAskTransitions.cleared(bare);
	expect(cleared).toEqual({});
	record('new-options-stored', [
		{
			name: 'new options store a null confirm',
			input: { item: bare, body: { options: 'o' } },
			output: withOptions
		},
		{
			name: 'new options reset old attachments',
			input: { item: withAttachments, body: { options: 'o', confirm: 'money' } },
			output: reset
		},
		{ name: 'clearing a plain item writes nothing', input: { item: bare }, output: cleared }
	]);
});
