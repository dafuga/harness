import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AddDesignButton from '../../../src/components/shared-primitives/AddDesignButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AddDesignButton shows the label it is given as its button text', () => {
	const newDesign = render(AddDesignButton, { props: { label: 'New design' } });
	expect(visibleText(newDesign.body)).toBe('New design');

	const another = render(AddDesignButton, { props: { label: 'Add a design' } });
	expect(visibleText(another.body)).toBe('Add a design');
});
