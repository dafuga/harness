import { expect, test } from 'vitest';
import {
	extractReviewWords,
	parseReviewFeedback
} from '../../../src/commands/development-tooling/build-command/reviewFeedback';

test('parseReviewFeedback ignores Approve/unresolved design reviews and preserves words', () => {
	const designUrl = `https://github.com/dafuga/harness/tree/${'a'.repeat(40)}/designs/pilot`;
	const base = {
		id: 'rev1',
		project: 'harness',
		question: 'Review the design (0123456789ab)?',
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		attachments: [{ kind: 'design', url: designUrl }]
	};
	expect(parseReviewFeedback({ ...base, answer: 'Approve' }, 'design')).toBeUndefined();
	expect(
		parseReviewFeedback({ ...base, resolved: false, answer: 'Fix' }, 'design')
	).toBeUndefined();
	expect(
		parseReviewFeedback({ ...base, needs_daniel: true, answer: 'Fix' }, 'design')
	).toBeUndefined();
	expect(parseReviewFeedback({ ...base, answer: 'Fix' }, 'plan')).toBeUndefined();

	const exactMulti = '  Keep $10 badge & <span> alignment\nLine 2 intact  ';
	expect(
		parseReviewFeedback({ ...base, answer: `Request changes\n${exactMulti}` }, 'design')
	).toEqual({
		item: 'rev1',
		question: 'Review the design (0123456789ab)?',
		feedback: exactMulti,
		canvas: 'pilot',
		previousCommit: 'a'.repeat(40)
	});
	expect(extractReviewWords('Request changes to header spacing')).toBe(
		'Request changes to header spacing'
	);
});

test('parseReviewFeedback ignores pilot/Approve plan reviews and preserves Daniel words', () => {
	const base = {
		id: 'p1',
		project: 'harness',
		question: 'Review the plan (abcdef012345)?',
		resolved: true,
		needs_daniel: false
	};
	expect(
		parseReviewFeedback(
			{ ...base, answered_by: 'Chief of Staff', answer: 'approved for Daniel (pilot rule)' },
			'plan'
		)
	).toBeUndefined();
	expect(
		parseReviewFeedback({ ...base, answered_by: 'Daniel via Hub', answer: 'Split header' }, 'plan')
	).toEqual({
		item: 'p1',
		question: 'Review the plan (abcdef012345)?',
		feedback: 'Split header'
	});
});

test('parseReviewFeedback prefers the latest pinned design over older attachments', () => {
	const oldUrl = `https://github.com/dafuga/harness/tree/${'a'.repeat(40)}/designs/pilot`;
	const latestUrl = `https://github.com/dafuga/harness/tree/${'b'.repeat(40)}/designs/pilot`;
	const item = {
		id: 'rev2',
		project: 'harness',
		question: 'Review the design (0123456789ab)?',
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		answer: 'Request changes\nTighten padding',
		attachments: [
			{ kind: 'design', url: oldUrl },
			{ kind: 'design', url: latestUrl }
		],
		planning: { artifacts: { design: { links: [{ url: latestUrl }] } } }
	};
	expect(parseReviewFeedback(item, 'design')).toMatchObject({
		canvas: 'pilot',
		previousCommit: 'b'.repeat(40),
		feedback: 'Tighten padding'
	});
});
