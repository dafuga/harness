import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import EmptyMessage from '../../../src/components/projects-sessions/hub-home/EmptyMessage.svelte';

test.each([
	['empty', 'status', 'Nothing here yet.'],
	['loading', 'status', 'Loading tasks...'],
	['offline', 'status', 'You are offline.'],
	['error', 'alert', 'Could not load tasks.'],
	['failed', 'alert', 'Request failed.']
] as const)('kind %s maps to role=%s and renders caller text', (kind, role, text) => {
	const { body } = render(EmptyMessage, { props: { kind, text } });
	expect(body).toContain('data-harness-component="empty-message"');
	expect(body).toContain(`data-kind="${kind}"`);
	expect(body).toContain(`role="${role}"`);
	expect(body).toContain(text);
	expect(body).not.toContain('Try again');
});

test('defaults to kind=empty and offers Try again only when retry is provided', () => {
	const without = render(EmptyMessage, { props: { text: 'No messages yet.' } }).body;
	expect(without).toContain('data-kind="empty"');
	expect(without).toContain('role="status"');
	expect(without).not.toContain('<button');

	const withRetry = render(EmptyMessage, {
		props: { kind: 'failed', text: 'Failed to sync.', retry() {} }
	}).body;
	expect(withRetry).toContain('role="alert"');
	expect(withRetry).toContain('>Try again<');
});
