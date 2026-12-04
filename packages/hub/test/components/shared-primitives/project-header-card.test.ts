import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ProjectHeaderCard from '../../../src/components/shared-primitives/ProjectHeaderCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ProjectHeaderCard shows the project name, open count and attention badge', () => {
	const first = render(ProjectHeaderCard, {
		props: { name: 'Harness', openText: '8 open', attentionText: '1 needs you' }
	});
	expect(visibleText(first.body)).toBe('Harness 8 open 1 needs you');

	const second = render(ProjectHeaderCard, {
		props: { name: 'Notes app', openText: '3 open', attentionText: '2 needs you' }
	});
	expect(visibleText(second.body)).toBe('Notes app 3 open 2 needs you');
});
