import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskTitleButton from '../../../src/components/shared-primitives/TaskTitleButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TaskTitleButton shows its design', () => {
	const { body } = render(TaskTitleButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
