import { expect, test } from 'vitest';
import { planTrackerItemMutation as plan } from '../../../src/utils/projects-sessions/planTrackerItemMutation';
import { context, item } from './trackerItemFixture';

test('only an answer to an open question leaves a blocked item releasable', () => {
	const held = { ...item, status: 'blocked', needs_daniel: 0, resolved: 1, question: 'Proceed?' };
	const asked = { ...held, needs_daniel: 1, resolved: 0 };
	const review = JSON.stringify({ fields: { needs_daniel: 1, question: 'Proceed?' } });
	const status = (action: 'answer' | 'resolve', target: typeof held, body = {}) =>
		plan({ action, item: target, body: { answer: 'noted', ...body } }, context).fields.status;
	for (const action of ['answer', 'resolve'] as const) {
		expect(status(action, held)).toBe('blocked');
		expect(status(action, asked)).toBeUndefined();
		expect(status(action, asked, { keep_blocked: true })).toBe('blocked');
		expect(status(action, held, { done: true })).toBe('done');
		expect(status(action, { ...held, status: 'in_progress' })).toBeUndefined();
		expect(status(action, { ...held, chief_review: review })).toBeUndefined();
	}
});
