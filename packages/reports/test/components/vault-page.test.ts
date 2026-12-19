import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';

test('an unconnected device gives no false assurance about waiting requests', () => {
	const page = render(VaultPage, { props: {} }).body;
	expect(page).toContain('Request count unavailable');
	expect(page).not.toContain('Nothing is waiting');
	expect(page).not.toContain('<button');
});
test('a reported count uses the actual device handoff only if supported', () => {
	expect(render(VaultPage, { props: { pending: 0 } }).body).toContain('Nothing is waiting');
	const page = render(VaultPage, { props: { pending: 2, open: () => {} } }).body;
	expect(page).toContain('2 requests waiting');
	expect(page).toContain('Open Vault');
});
