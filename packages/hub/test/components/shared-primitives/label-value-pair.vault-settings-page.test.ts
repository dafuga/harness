import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabelValuePair from '../../../src/components/shared-primitives/LabelValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the identity variant shows the computer name, then its activity', () => {
	const studio = render(LabelValuePair, {
		props: { label: 'Studio Mac', value: 'Active now', variant: 'identity' }
	});
	expect(visibleText(studio.body)).toBe('Studio Mac Active now');
	expect(studio.body).toContain('data-variant="identity"');
});

test('the identity variant takes its name and activity from its props', () => {
	const laptop = render(LabelValuePair, {
		props: { label: 'Work Laptop', value: 'Idle for 2 hours', variant: 'identity' }
	});
	expect(visibleText(laptop.body)).toBe('Work Laptop Idle for 2 hours');
});
