import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusDotLabel from '../../../src/components/shared-primitives/StatusDotLabel.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusDotLabel shows its design', () => {
	const blocked = render(StatusDotLabel, { props: { label: 'Blocked' } });
	expect(visibleText(blocked.body)).toBe('Blocked');

	const computers = render(StatusDotLabel, { props: { label: 'Computers', tone: 'info' } });
	expect(visibleText(computers.body)).toBe('Computers');
});
