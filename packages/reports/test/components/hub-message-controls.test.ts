import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import { expect, test, vi } from 'vitest';
import MessageBox from '../../src/components/projects-sessions/hub-home/MessageBox.svelte';
import MessageBubble from '../../src/components/projects-sessions/hub-home/MessageBubble.svelte';

test('MessageBubble renders author, status, history toggle, safe links and actions', () => {
	const actions = createRawSnippet(() => ({
		render: () => '<button type="button">Reply</button>'
	}));
	const html = render(MessageBubble, {
		props: {
			as: 'li',
			from: 'agent',
			author: 'Atlas',
			text: 'Review https://example.org/pr',
			time: '12:04',
			status: 'delivered',
			statusText: 'Delivered to Atlas',
			liveStatus: true,
			link: { href: 'https://example.org/artifact', label: 'Open build' },
			hiddenCount: 3,
			historyExpanded: false,
			onToggleHistory: vi.fn(),
			actions
		}
	}).body;
	expect(html).toContain('<li');
	expect(html).toContain('data-status="delivered"');
	expect(html).toContain('Atlas');
	expect(html).toContain('Delivered to Atlas · 12:04');
	expect(html).toContain('role="status"');
	expect(html).toContain('href="https://example.org/pr"');
	expect(html).toContain('href="https://example.org/artifact"');
	expect(html).toContain('Open build');
	expect(html).toContain('Show 3 earlier messages');
	expect(html).toContain('aria-expanded="false"');
	expect(html).toContain('>Reply<');

	const expanded = render(MessageBubble, {
		props: {
			from: 'you',
			text: 'ok',
			time: '12:05',
			hiddenCount: 1,
			historyExpanded: true,
			onToggleHistory: vi.fn()
		}
	}).body;
	expect(expanded).toContain('Hide earlier messages');
	expect(expanded).toContain('aria-expanded="true"');
});

test('MessageBubble blocks unsafe links and marks missing text explicitly', () => {
	const html = render(MessageBubble, {
		props: {
			from: 'agent',
			text: '   ',
			time: '12:06',
			link: { href: 'javascript:alert(1)', label: 'Bad' }
		}
	}).body;
	expect(html).not.toContain('javascript:');
	expect(html).not.toContain('<a ');
	expect(html).toContain('Message text unavailable.');
});

test('MessageBox enforces disabled, blank, and maxlength guards with feedback and cancel', () => {
	const base = {
		value: 'Hello',
		label: 'Message Atlas',
		action: 'Send',
		sending: false,
		send: vi.fn(async () => {})
	};
	const disabled = render(MessageBox, { props: { ...base, disabled: true } }).body;
	expect(disabled).toMatch(/<textarea[^>]+disabled/);
	expect(disabled).toMatch(/<button[^>]+type="submit"[^>]+disabled/);
	expect(disabled).not.toContain('Sending…');

	const blank = render(MessageBox, { props: { ...base, value: '   ' } }).body;
	expect(blank).toMatch(/<button[^>]+type="submit"[^>]+disabled/);

	const oversized = render(MessageBox, {
		props: { ...base, value: 'abcdef', maxlength: 4 }
	}).body;
	expect(oversized).toMatch(/<button[^>]+type="submit"[^>]+disabled/);

	const feedback = render(MessageBox, {
		props: {
			...base,
			chat: true,
			error: 'Message not confirmed.',
			status: 'Listening…',
			onCancel: vi.fn(),
			cancelLabel: 'Cancel reply'
		}
	}).body;
	expect(feedback).toContain('aria-invalid="true"');
	expect(feedback).toContain('Cancel reply');
	expect(feedback).toContain('role="alert"');
	expect(feedback).toContain('Message not confirmed.');
	expect(feedback).toContain('role="status"');
	expect(feedback).toContain('Listening…');
	const afterForm = feedback.split('</form>')[1] ?? '';
	expect(afterForm).toContain('Message not confirmed.');
	expect(afterForm).toContain('Listening…');
});
