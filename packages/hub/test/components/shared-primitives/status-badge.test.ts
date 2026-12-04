import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusBadge, { example } from '../../../src/components/shared-primitives/StatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusBadge shows its status text from the example props and from a second set', () => {
	const live = render(StatusBadge, { props: example });
	expect(visibleText(live.body)).toBe('live');

	const idle = render(StatusBadge, { props: { text: 'idle 6 min' } });
	expect(visibleText(idle.body)).toBe('idle 6 min');
});
