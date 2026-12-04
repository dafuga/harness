import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import InitialsAvatar, {
	example
} from '../../../src/components/shared-primitives/InitialsAvatar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('InitialsAvatar shows the initials it is given', () => {
	expect(visibleText(render(InitialsAvatar, { props: example }).body)).toBe('HC');
	expect(visibleText(render(InitialsAvatar, { props: { initials: 'NC' } }).body)).toBe('NC');
});
