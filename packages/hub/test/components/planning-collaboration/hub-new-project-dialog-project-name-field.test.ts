import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewProjectDialogProjectNameField from '../../../src/components/planning-collaboration/HubNewProjectDialogProjectNameField.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewProjectDialogProjectNameField shows its design', () => {
	const design = render(HubNewProjectDialogProjectNameField, { props: { label: 'Project name' } });
	expect(visibleText(design.body)).toBe('Project name');

	const other = render(HubNewProjectDialogProjectNameField, {
		props: { label: 'Repository name' }
	});
	expect(visibleText(other.body)).toBe('Repository name');
});
