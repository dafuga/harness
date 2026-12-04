import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskList from '../../../src/components/shared-primitives/TaskList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TaskList shows its design', () => {
	const { body } = render(TaskList, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
