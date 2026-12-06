import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconTile, { examples } from '../../../src/components/shared-primitives/IconTile.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** A caller-owned glyph that is not the laptop, so the test can tell which glyph was drawn. */
const circleGlyph = createRawSnippet(() => ({
	render: () =>
		'<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" /></svg>'
}));

test('the VaultSettingsPage example draws the raised tile with the laptop glyph and no text', () => {
	const { body } = render(IconTile, { props: examples.VaultSettingsPage as never });
	expect(visibleText(body)).toBe('');
	expect(body).toContain('data-variant="raised"');
	expect(body).toContain('<rect x="3" y="4" width="18" height="12" rx="2"');
	expect(body).toContain('<path d="M8 20h8M12 16v4"');
	expect(body).not.toContain('M3 14l5-4 4 3 3-2 6 5');
});

test('the raised tile draws a different caller glyph and still no text', () => {
	const { body } = render(IconTile, {
		props: { variant: 'raised', icon: circleGlyph } as never
	});
	expect(visibleText(body)).toBe('');
	expect(body).toContain('data-variant="raised"');
	expect(body).toContain('<circle');
	expect(body).not.toContain('<rect x="3" y="4"');
});

test('without the variant the tile keeps its original markup and glyph', () => {
	const { body } = render(IconTile, { props: {} as never });
	expect(body).not.toContain('data-variant');
	expect(body).toContain('M3 14l5-4 4 3 3-2 6 5');
});
