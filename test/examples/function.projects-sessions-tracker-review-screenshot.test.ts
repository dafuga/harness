import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerReviewScreenshot } from '../../src/utils/projects-sessions/trackerReviewScreenshot';

const unit = {
	unitId: 'function.projects-sessions-tracker-review-screenshot',
	symbol: 'trackerReviewScreenshot'
};
const question = 'Review the design (abcdef012345)?';
const image = 'data:image/png;base64,AAAA';
const good = {
	review_screenshot: image,
	answer: 'Request changes\nfix',
	review_question: question
};
const openItem = { id: 'item-fixture', question, needs_daniel: 1, resolved: 0 };

function fail(call: () => unknown): { status: number; message: string } {
	try {
		call();
	} catch (error) {
		const caught = error as Error & { status?: number };
		return { status: caught.status ?? 0, message: caught.message };
	}
	throw new Error('Expected the screenshot request to be refused');
}

function attachmentsOf(record: { attachments?: string }) {
	return JSON.parse(record.attachments ?? '[]') as Array<Record<string, unknown>>;
}

function docKeysOf(record: { attachment_docs?: string }) {
	return Object.keys(JSON.parse(record.attachment_docs ?? '{}') as object);
}

test('no-screenshot leaves the item untouched without a screenshot', () => {
	const result = trackerReviewScreenshot({ id: 'i' } as never, { answer: 'x' });
	expect(result).toEqual({});
	recordExampleCases(
		{ ...unit, state: 'no-screenshot', evidence: 'examples-cases', file: 'no-screenshot.json' },
		[{ name: 'request without a screenshot adds nothing', input: { answer: 'x' }, output: {} }]
	);
});

test('stores-document keeps the screenshot as a doc named in the answer', () => {
	const out = trackerReviewScreenshot(openItem as never, good);
	const list = attachmentsOf(out);
	expect(list).toHaveLength(1);
	expect(list).toMatchObject([{ kind: 'doc', title: 'Review screenshot' }]);
	expect(list[0].id).toMatch(/^[0-9a-f]{64}$/);
	expect(out.answer).toBe(
		`Request changes\nfix\nReview screenshot: /items/item-fixture/attachments/${list[0].id}`
	);
	expect(docKeysOf(out)).toEqual([list[0].id]);
	recordExampleCases(
		{ ...unit, state: 'stores-document', evidence: 'examples-cases', file: 'stores-document.json' },
		[
			{
				name: 'screenshot becomes one stored doc named in the answer',
				input: { item: openItem, body: good },
				output: {
					answer: out.answer,
					attachments: list,
					attachmentDocKeys: docKeysOf(out)
				}
			}
		]
	);
});

test('keeps-existing preserves prior attachments and their documents', () => {
	const old = { kind: 'doc', title: 'Old', id: 'a'.repeat(64), bytes: 3 };
	const item = {
		...openItem,
		attachments: JSON.stringify([old]),
		attachment_docs: JSON.stringify({ [old.id]: 'packed' })
	};
	const out = trackerReviewScreenshot(item as never, good);
	const list = attachmentsOf(out);
	const docs = JSON.parse(out.attachment_docs ?? '{}') as Record<string, string>;
	expect(list).toHaveLength(2);
	expect(list[0]).toEqual(old);
	expect(docs[old.id]).toBe('packed');
	expect(Object.keys(docs)).toHaveLength(2);
	recordExampleCases(
		{ ...unit, state: 'keeps-existing', evidence: 'examples-cases', file: 'keeps-existing.json' },
		[
			{
				name: 'existing attachment stays first and its doc stays packed',
				input: { item, body: good },
				output: { attachmentCount: list.length, first: old, docKeyCount: Object.keys(docs).length }
			}
		]
	);
});

test('invalid-request refuses wrong version, answer, image or resolved review', () => {
	const refusal = 'A screenshot must accompany a request for changes to the current review';
	const cases = [
		{
			name: 'answer is not a request for changes',
			body: { ...good, answer: 'Looks good' },
			item: openItem
		},
		{ name: 'review version differs', body: { ...good, review_question: 'other' }, item: openItem },
		{
			name: 'image is not a png, jpeg or webp',
			body: { ...good, review_screenshot: 'data:image/gif;base64,AAAA' },
			item: openItem
		},
		{ name: 'review is already resolved', body: good, item: { ...openItem, resolved: 1 } }
	];
	const recorded = cases.map(({ name, body, item }) => {
		const error = fail(() => trackerReviewScreenshot(item as never, body));
		expect(error).toEqual({ status: 400, message: refusal });
		return { name, input: { item, body }, error };
	});
	recordExampleCases(
		{ ...unit, state: 'invalid-request', evidence: 'examples-cases', file: 'invalid-request.json' },
		recorded
	);
});

test('no-room refuses a fifth attachment when four are already held', () => {
	const held = ['a', 'b', 'c', 'd'].map((letter) => ({
		kind: 'doc',
		title: 'T',
		id: letter.repeat(64),
		bytes: 1
	}));
	const item = { ...openItem, attachments: JSON.stringify(held) };
	const error = fail(() => trackerReviewScreenshot(item as never, good));
	expect(error.message).toBe('The review has no room for another attachment');
	recordExampleCases(
		{ ...unit, state: 'no-room', evidence: 'examples-cases', file: 'no-room.json' },
		[
			{
				name: 'four held attachments refuse another screenshot',
				input: { item, body: good },
				error: { status: error.status, message: error.message }
			}
		]
	);
});
