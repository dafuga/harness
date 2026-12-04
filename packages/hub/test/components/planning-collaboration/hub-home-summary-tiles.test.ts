import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeSummaryTiles from '../../../src/components/planning-collaboration/HubHomeSummaryTiles.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomeSummaryTiles shows its design', () => {
	const { body } = render(HubHomeSummaryTiles, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
