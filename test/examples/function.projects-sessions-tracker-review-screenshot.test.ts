import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { TrackerItemSnapshot } from '../../src/utils/projects-sessions/planTrackerItemMutation.types';
import { trackerReviewScreenshot } from '../../src/utils/projects-sessions/trackerReviewScreenshot';

const question = 'Review the design (abcdef012345)?';
const image = 'data:image/png;base64,AAAA';
const item = { id: 'item-fixture', question, needs_daniel: 1, resolved: 0 } as TrackerItemSnapshot;
const body = {
	review_screenshot: image,
	answer: 'Request changes\nfix',
	review_question: question
};

function attachment(id: string) {
	return { kind: 'doc', title: 'T', id, bytes: 1 };
}

function fullItem() {
	const attachments = ['a', 'b', 'c', 'd'].map((letter) => attachment(letter.repeat(64)));
	return {
		...item,
		attachments: JSON.stringify(attachments)
	} as never;
}

function refusal(run: () => unknown): unknown {
	try {
		run();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

function expectRefused(error: unknown, message: string) {
	expect(error).toBeInstanceOf(Error);
	expect((error as Error).message).toBe(message);
	expect((error as { status?: number }).status).toBe(400);
}

const refusalMessage = 'A screenshot must accompany a request for changes to the current review';

test('a request without a screenshot adds nothing', () => {
	const result = trackerReviewScreenshot({ id: 'i' } as never, { answer: 'x' });
	expect(result).toEqual({});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-review-screenshot',
			symbol: 'trackerReviewScreenshot',
			state: 'no-screenshot',
			evidence: 'examples-cases',
			file: 'no-screenshot.json'
		},
		[{ name: 'no screenshot returns an empty patch', input: { answer: 'x' }, output: {} }]
	);
});

test('a screenshot becomes a stored document named in the answer', () => {
	const result = trackerReviewScreenshot(item, body) as Record<string, string>;
	const listing = JSON.parse(result.attachments) as Array<Record<string, unknown>>;
	expect(listing).toHaveLength(1);
	expect(listing[0]).toMatchObject({ kind: 'doc', title: 'Review screenshot' });
	expect(String(listing[0].id)).toMatch(/^[0-9a-f]{64}$/);
	expect(result.answer).toBe(
		`Request changes\nfix\nReview screenshot: /items/item-fixture/attachments/${listing[0].id}`
	);
	expect(Object.keys(JSON.parse(result.attachment_docs))).toEqual([listing[0].id]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-review-screenshot',
			symbol: 'trackerReviewScreenshot',
			state: 'stores-document',
			evidence: 'examples-cases',
			file: 'stores-document.json'
		},
		[
			{
				name: 'screenshot is stored and named in the answer',
				input: { answer: 'Request changes\nfix' },
				output: { answer: result.answer, attachmentKinds: ['doc'] }
			}
		]
	);
});

test('existing attachments and documents are kept', () => {
	const old = { kind: 'doc', title: 'Old', id: 'a'.repeat(64), bytes: 3 };
	const existing = {
		...item,
		attachments: JSON.stringify([old]),
		attachment_docs: JSON.stringify({ [old.id]: 'packed' })
	} as never;
	const result = trackerReviewScreenshot(existing, body) as Record<string, string>;
	const attachments = JSON.parse(result.attachments) as Array<Record<string, unknown>>;
	const docs = JSON.parse(result.attachment_docs) as Record<string, string>;
	expect(attachments).toHaveLength(2);
	expect(attachments[0]).toEqual(old);
	expect(docs[old.id]).toBe('packed');
	expect(Object.keys(docs)).toHaveLength(2);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-review-screenshot',
			symbol: 'trackerReviewScreenshot',
			state: 'keeps-existing',
			evidence: 'examples-cases',
			file: 'keeps-existing.json'
		},
		[
			{
				name: 'old attachment and packed document are kept',
				input: { existingAttachments: 1 },
				output: { attachments: attachments.length, oldDocument: docs[old.id] }
			}
		]
	);
});

test('wrong version, answer or image is refused', () => {
	const cases = {
		'answer is not a change request': { ...body, answer: 'Looks good' },
		'review question is another version': { ...body, review_question: 'other' },
		'image is not a png, jpeg or webp': {
			...body,
			review_screenshot: 'data:image/gif;base64,AAAA'
		},
		'review is already resolved': body
	};
	const resolved = { ...item, resolved: 1 } as never;
	const errors = [
		refusal(() => trackerReviewScreenshot(item, cases['answer is not a change request'])),
		refusal(() => trackerReviewScreenshot(item, cases['review question is another version'])),
		refusal(() => trackerReviewScreenshot(item, cases['image is not a png, jpeg or webp'])),
		refusal(() => trackerReviewScreenshot(resolved, body))
	];
	for (const error of errors) expectRefused(error, refusalMessage);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-review-screenshot',
			symbol: 'trackerReviewScreenshot',
			state: 'invalid-request',
			evidence: 'examples-cases',
			file: 'invalid-request.json'
		},
		[
			{ name: 'answer is not a change request', input: 'Looks good', error: refusalMessage },
			{ name: 'other review version', input: 'other', error: refusalMessage },
			{ name: 'gif image', input: 'image/gif', error: refusalMessage },
			{ name: 'resolved review', input: 'resolved', error: refusalMessage }
		]
	);
});

test('a review with four attachments has no room', () => {
	const error = refusal(() => trackerReviewScreenshot(fullItem(), body));
	expect(error).toBeInstanceOf(Error);
	expect((error as Error).message).toBe('The review has no room for another attachment');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-review-screenshot',
			symbol: 'trackerReviewScreenshot',
			state: 'no-room',
			evidence: 'examples-cases',
			file: 'no-room.json'
		},
		[
			{
				name: 'four attachments leave no room',
				input: { attachments: 4 },
				error: 'The review has no room for another attachment'
			}
		]
	);
});
