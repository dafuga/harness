import { runDraft } from '../../src/components/projects-sessions/hub-home/ChatWindow.svelte';
import { ReviewScreenshot } from '../../src/components/projects-sessions/DeliveryReviewActions.svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import MessageBox from '../../src/components/projects-sessions/hub-home/MessageBox.svelte';
import { homeChatInput } from '../../src/lib/projects-sessions/hub-home/homeChatInput';

const message = {
	id: '10293847-1283-4123-8123-012345678901',
	agentId: 'agent',
	itemId: 'wh13p3',
	kind: 'message',
	runId: 'mac#15',
	text: 'Keep this draft',
	question: null
};
const reviewScreenshot = 'data:image/png;base64,AAAA';

test('a text-only composer keeps its draft and offers no file picker', () => {
	const send = vi.fn();
	const html = render(MessageBox, {
		props: { value: message.text, label: 'Comment', action: 'Send', sending: false, send }
	}).body;
	expect(html).toContain(message.text);
	expect(html).not.toContain('type="file"');
	expect(send).not.toHaveBeenCalled();
});

test('live messages cannot carry a review screenshot or arbitrary files', () => {
	expect(homeChatInput.safeParse(message).success).toBe(true);
	expect(homeChatInput.safeParse({ ...message, reviewScreenshot }).success).toBe(false);
	expect(homeChatInput.safeParse({ ...message, files: ['notes.pdf'] }).success).toBe(false);
});

test('a screenshot requires a request for changes on a versioned review', () => {
	const review = {
		...message,
		runId: undefined,
		kind: 'answer',
		question: 'Review the design (abcdef123456)?',
		text: 'Request changes\nFix the title',
		reviewScreenshot
	};
	expect(homeChatInput.safeParse(review).success).toBe(true);
	expect(homeChatInput.safeParse({ ...review, text: 'Approve' }).success).toBe(false);
	expect(homeChatInput.safeParse({ ...review, question: 'Proceed?' }).success).toBe(false);
});

function reviewBox(name: string, blocked = false) {
	return render(MessageBox, {
		props: {
			value: 'Fix the title',
			label: 'Comment',
			action: 'Send request',
			sending: false,
			send: vi.fn(),
			screenshot: { name, blocked, processing: false, status: '', select: vi.fn(), remove: vi.fn() }
		}
	}).body;
}

test('review requests offer one image and removal only when attached', () => {
	const empty = reviewBox('');
	expect(empty).toContain('accept="image/png,image/jpeg,image/webp"');
	expect(empty).not.toContain('Remove screenshot');
	const filled = reviewBox('title.png');
	expect(filled).toContain('title.png');
	expect(filled).toContain('Remove screenshot');
	expect(filled).not.toMatch(/type="submit"[^>]*disabled/);
	expect(reviewBox('', true)).toMatch(/type="submit"[^>]*disabled/);
});

test('a failed replacement blocks sending until removal or a successful retry', async () => {
	const encode = vi
		.fn()
		.mockResolvedValueOnce(reviewScreenshot)
		.mockRejectedValueOnce(new Error())
		.mockResolvedValueOnce(reviewScreenshot);
	const photo = new ReviewScreenshot(encode);
	const first = new File([], 'first.png');
	const pending = photo.select(first);
	expect(photo.blocked).toBe(true);
	await pending;
	expect(photo.blocked).toBe(false);
	await photo.select(new File([], 'broken.jpg'));
	expect(photo.data).toBe(reviewScreenshot);
	expect(photo.name).toBe(first.name);
	expect(photo.blocked).toBe(true);
	expect(photo.status).toContain('previous screenshot');
	photo.remove();
	expect(photo.data).toBeUndefined();
	expect(photo.name).toBe('');
	expect(photo.blocked).toBe(false);
	await photo.select(first);
	expect(photo.data).toBe(reviewScreenshot);
});

test('reopening restores the exact run and late completion cannot clear a different run', ({
	onTestFinished
}) => {
	const values = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value)
	});
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const workspace = {};
	const agent = { id: 'agent', itemId: 'wh13p3', runId: 'mac#15' };
	const original = runDraft(workspace, agent);
	original.text = 'Same text';
	const next = runDraft(workspace, { ...agent, runId: 'mac#16' });
	expect(next.text).toBe('');
	next.text = original.text;
	expect(runDraft(workspace, { ...agent }).text).toBe('Same text');
	expect(runDraft({}, agent).text).toBe('');
	original.text = '';
	expect(next.text).toBe('Same text');
	expect(values.size).toBe(0);
	const signed = runDraft(workspace, agent, 'owner');
	signed.text = 'First';
	expect(runDraft({}, agent, 'other').text).toBe('');
	expect(runDraft({}, { ...agent, runId: 'mac#16' }, 'owner').text).toBe('');
	const reopened = runDraft({}, agent, 'owner');
	expect(reopened.text).toBe('First');
	reopened.text = 'Newer';
	signed.text = '';
	expect(runDraft({}, agent, 'owner').text).toBe('Newer');
	reopened.text = '';
	expect(runDraft({}, agent, 'owner').text).toBe('');
});
