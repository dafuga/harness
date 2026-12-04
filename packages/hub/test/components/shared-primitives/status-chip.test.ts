import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusChip from '../../../src/components/shared-primitives/StatusChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusChip shows its design', () => {
	const { body } = render(StatusChip, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
