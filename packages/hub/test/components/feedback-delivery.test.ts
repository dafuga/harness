import { expect, test, vi } from 'vitest';
import {
	feedbackSender,
	linkedFeedback,
	type Feedback
} from '../../src/components/projects-sessions/feedbackDelivery';

test('MOCK success and failure never construct a network provider; production refuses both', async () => {
	const connect = vi.fn();
	const data = {} as Feedback;
	await feedbackSender('test', 'success', connect).send(data);
	await expect(feedbackSender('development', 'failure', connect).send(data)).rejects.toThrow(
		'MOCK'
	);
	for (const choice of ['success', 'failure', 'unknown'])
		expect(() => feedbackSender('production', choice, connect)).toThrow();
	expect(connect).not.toHaveBeenCalled();
});

test('only an exact confirmed receipt is accepted and no oversized submission leaves the browser', async () => {
	const submitFeedback = vi.fn();
	const send = linkedFeedback({ submitFeedback }, 'a'.repeat(40));
	const data = { id: 'test', kind: 'feedback' } as Feedback;
	await expect(send({ ...data, note: 'é'.repeat(31000) })).rejects.toThrow();
	expect(submitFeedback).not.toHaveBeenCalled();
	for (const reply of [
		null,
		{ id: 'test', status: 'queued' },
		{ id: 'other', status: 'sent', itemId: 'abcdefghij' },
		{ id: 'test', status: 'sent' }
	]) {
		submitFeedback.mockResolvedValueOnce(reply);
		await expect(send(data)).rejects.toThrow('Unconfirmed');
	}
});

test('retired HTTP route cannot queue or store any content', async () => {
	const { POST } = await import('../../src/routes/api/feedback/+server');
	expect(POST().status).toBe(410);
});
