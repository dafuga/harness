import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewProjectDialogCreateProjectButton, {
	example
} from '../../../src/components/planning-collaboration/HubNewProjectDialogCreateProjectButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewProjectDialogCreateProjectButton shows the design example label', () => {
	const { body } = render(HubNewProjectDialogCreateProjectButton, { props: example });
	expect(visibleText(body)).toBe('Create project');
});

test('HubNewProjectDialogCreateProjectButton shows the label it is given', () => {
	const { body } = render(HubNewProjectDialogCreateProjectButton, {
		props: { label: 'Save repository', disabled: true }
	});
	expect(visibleText(body)).toBe('Save repository');
});
