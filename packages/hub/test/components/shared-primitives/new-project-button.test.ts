import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewProjectButton, {
	example
} from '../../../src/components/shared-primitives/NewProjectButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewProjectButton shows its design', () => {
	expect(visibleText(render(NewProjectButton, { props: example }).body)).toBe('New project');
	expect(visibleText(render(NewProjectButton, { props: { label: 'Create project' } }).body)).toBe(
		'Create project'
	);
});
