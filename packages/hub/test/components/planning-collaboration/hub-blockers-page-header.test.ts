import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubBlockersPageHeader, {
	example
} from '../../../src/components/planning-collaboration/HubBlockersPageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubBlockersPageHeader shows its eyebrow, count and summary for each set of props', () => {
	const design = render(HubBlockersPageHeader, { props: example });
	expect(visibleText(design.body)).toBe(
		'Blockers 8 blockers 3 need you · 2 wait on another item · duplicates merged'
	);

	const other = render(HubBlockersPageHeader, {
		props: { eyebrow: 'Open items', title: '2 blockers', summary: '1 needs you' }
	});
	expect(visibleText(other.body)).toBe('Open items 2 blockers 1 needs you');
});
