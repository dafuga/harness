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

test('LabelValuePair shows its label and value', () => {
	const task = render(LabelValuePair, {
		props: { label: 'Task', value: 'Rotate OpenAI key' }
	});
	expect(visibleText(task.body)).toBe('Task Rotate OpenAI key');

	const session = render(LabelValuePair, {
		props: { label: 'Session for', value: 'Harness UI Work' }
	});
	expect(visibleText(session.body)).toBe('Session for Harness UI Work');
});
