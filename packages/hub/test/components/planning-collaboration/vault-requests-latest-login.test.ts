import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestsLatestLogin from '../../../src/components/planning-collaboration/VaultRequestsLatestLogin.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestsLatestLogin shows its design', () => {
	const design = render(VaultRequestsLatestLogin, {
		props: {
			heading: 'Latest login · Atlas-Mac',
			summary: 'Latest login: github.com via Atlas-Mac, 2 min ago'
		}
	});
	expect(visibleText(design.body)).toBe(
		'Latest login · Atlas-Mac Latest login: github.com via Atlas-Mac, 2 min ago'
	);

	const other = render(VaultRequestsLatestLogin, {
		props: {
			heading: 'Latest login · Forge-PC',
			summary: 'Latest login: gitlab.com via Forge-PC, 5 min ago'
		}
	});
	expect(visibleText(other.body)).toBe(
		'Latest login · Forge-PC Latest login: gitlab.com via Forge-PC, 5 min ago'
	);
});
