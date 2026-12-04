import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RefreshIconButton from '../../../src/components/shared-primitives/RefreshIconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RefreshIconButton is icon-only and shows no visible text for either prop set', () => {
	const first = render(RefreshIconButton, { props: { label: 'Refresh requests' } });
	const second = render(RefreshIconButton, { props: { label: 'Reload queue' } });
	expect(visibleText(first.body)).toBe('');
	expect(visibleText(second.body)).toBe('');
});
