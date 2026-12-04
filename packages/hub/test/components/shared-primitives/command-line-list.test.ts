import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CommandLineList from '../../../src/components/shared-primitives/CommandLineList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CommandLineList shows each command line in order', () => {
	const { body } = render(CommandLineList, {
		props: { lines: ['git', 'push', 'origin', 'design/j8xn9q-missing-screens'] }
	});
	expect(visibleText(body)).toBe('git push origin design/j8xn9q-missing-screens');
});

test('CommandLineList renders whatever lines it is given', () => {
	const { body } = render(CommandLineList, {
		props: { lines: ['npm test', 'git status'] }
	});
	expect(visibleText(body)).toBe('npm test git status');
});
