import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';

const privacy = 'Agents never see a password, card or key.';

test('an unconnected device gives no false assurance about waiting requests', () => {
	const page = render(VaultPage, { props: {} }).body;
	expect(page).toContain('Request count unavailable');
	expect(page).toContain(privacy);
	expect(page).toContain('Check Vault on your paired iPhone.');
	expect(page).not.toContain('Nothing is waiting');
	expect(page).not.toContain('<button');
});
test('a reported count uses the actual device handoff only if supported', () => {
	const empty = render(VaultPage, { props: { pending: 0 } }).body;
	expect(empty).toContain('Nothing is waiting');
	expect.soft(empty).toContain(privacy);
	expect(empty).not.toContain('Review this request');

	const single = render(VaultPage, { props: { pending: 1 } }).body;
	expect(single).toContain('1 request waiting for review.');
	expect(single).toContain('Review this request in Vault on your paired iPhone.');
	expect(single).not.toContain('<button');

	const multiple = render(VaultPage, { props: { pending: 2 } }).body;
	expect(multiple).toContain('Review these requests in Vault on your paired iPhone.');

	const page = render(VaultPage, { props: { pending: 2, open: () => {} } }).body;
	expect(page).toContain('2 requests waiting for review.');
	expect(page).toContain(privacy);
	expect(page).toContain('paired iPhone');
	expect(page).not.toContain('Review these requests');
	expect(page).toContain('Open Vault');
});

test('the Vault summary never signals that the Home greeting replaces the page title', () => {
	for (const pending of [undefined, 0, 1, 2]) {
		const { body } = render(VaultPage, { props: { pending } });
		expect(body).not.toContain('oh-heading');
		expect(body).toContain('role="status"');
	}
});
