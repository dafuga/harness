import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconButton, { examples } from '../../../src/components/shared-primitives/IconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconButton HubWorkDialog variant draws no visible text for either set of props', () => {
	const dialog = render(IconButton, { props: examples.HubWorkDialog });
	const other = render(IconButton, { props: { label: 'Dismiss', variant: 'close' } });
	expect(visibleText(dialog.body)).toBe('');
	expect(visibleText(other.body)).toBe('');
	expect(dialog.body).toContain('aria-label="×"');
	expect(other.body).toContain('aria-label="Dismiss"');
});

test('IconButton close variant draws the 14px close icon; the default keeps its arrow', () => {
	const dialog = render(IconButton, { props: examples.HubWorkDialog });
	const back = render(IconButton, { props: { label: 'Back' } });
	expect(dialog.body).toContain('viewBox="0 0 14 14"');
	expect(dialog.body).toContain('d="M2 2l10 10M12 2L2 12"');
	expect(dialog.body).toContain('icon-button-close');
	expect(back.body).toContain('d="M19 12H5M11 6l-6 6 6 6"');
	expect(back.body).not.toContain('icon-button-close');
});
