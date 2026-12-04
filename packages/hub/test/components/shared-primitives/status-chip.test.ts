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

test('StatusChip shows the word it is given', () => {
	const spec = render(StatusChip, { props: { text: 'spec' } });
	const green = render(StatusChip, { props: { text: 'green' } });
	expect(visibleText(spec.body)).toBe('spec');
	expect(visibleText(green.body)).toBe('green');
});
