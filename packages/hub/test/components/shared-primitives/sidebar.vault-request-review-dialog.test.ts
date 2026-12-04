import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar from '../../../src/components/shared-primitives/Sidebar.svelte';
import { examples } from '../../../src/components/shared-primitives/Sidebar.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('Sidebar draws the VaultRequestReviewDialog example brand, navigation and settings', () => {
	const { body } = render(Sidebar, { props: examples.VaultRequestReviewDialog });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks Reminders Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-review[^"]*"/);
});

test('Sidebar VaultRequestReviewDialog variant shows other items and the settings label', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Vault Review',
			items: [
				{ label: 'Approvals', href: '/approvals' },
				{ label: 'Audit log', href: '/audit' }
			],
			settings: 'Preferences',
			variant: 'vault-request-review-dialog'
		}
	});
	expect(visibleText(body)).toBe('Vault Review Approvals Audit log Preferences');
	expect(body).toMatch(/class="sidebar sidebar-review[^"]*"/);
	expect(body).toContain('href="/settings"');
});
