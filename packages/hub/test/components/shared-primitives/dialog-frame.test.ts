import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { example } from '../../../src/components/shared-primitives/DialogFrame.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DialogFrame shows the design example text', () => {
	const { body } = render(DialogFrame, { props: example });
	expect(visibleText(body)).toBe('Scheduled tasks 6 upcoming · 5 routines Schedule');
});

test('DialogFrame shows the text it is given', () => {
	const { body } = render(DialogFrame, {
		props: {
			title: 'Routines',
			summary: '3 upcoming · 1 routine',
			scheduleLabel: 'Plan',
			closeLabel: 'Dismiss'
		}
	});
	expect(visibleText(body)).toBe('Routines 3 upcoming · 1 routine Plan');
	expect(body).toContain('aria-label="Dismiss"');
});

test('DialogFrame passes generic header actions through to its caller', () => {
	const actions = createRawSnippet(() => ({ render: () => '<button>Save</button>' }));
	const { body } = render(DialogFrame, {
		props: { title: 'Project', subtitle: 'Settings', actions }
	});
	expect(visibleText(body)).toBe('Project Settings Save');
});
