import { expect, test } from 'vitest';
import { trackerOpenDecision } from '../../../src/helpers/projects-sessions/trackerOpenDecision';

const blocked = { id: 'blocked001', title: 'Held work', status: 'blocked', needs_daniel: 0 };

test('an open decision is a published or held unanswered flag', () => {
	const held = JSON.stringify({ fields: { needs_daniel: 1, question: 'Held?' } });
	const blockerOnly = JSON.stringify({ fields: { blocked_reason: 'waiting' } });
	expect(trackerOpenDecision(blocked)).toBeUndefined();
	expect(trackerOpenDecision({ ...blocked, chief_review: blockerOnly })).toBeUndefined();
	expect(trackerOpenDecision({ ...blocked, chief_review: held })).toEqual({ question: 'Held?' });
	expect(trackerOpenDecision({ ...blocked, needs_daniel: 1, question: 'Seen?' })).toEqual({
		question: 'Seen?'
	});
});
