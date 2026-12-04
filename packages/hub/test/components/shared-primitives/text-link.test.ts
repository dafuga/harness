import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextLink from '../../../src/components/shared-primitives/TextLink.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextLink shows its design', () => {
	const design = render(TextLink, { props: { text: 'How it works', href: '#how-it-works' } });
	expect(visibleText(design.body)).toBe('How it works');

	const download = render(TextLink, { props: { text: 'Download', href: '#download' } });
	expect(visibleText(download.body)).toBe('Download');
});
