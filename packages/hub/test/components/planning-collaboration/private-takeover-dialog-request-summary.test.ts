import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateTakeoverDialogRequestSummary from '../../../src/components/planning-collaboration/PrivateTakeoverDialogRequestSummary.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateTakeoverDialogRequestSummary shows its design', () => {
	const { body } = render(PrivateTakeoverDialogRequestSummary, {
		props: {
			site: 'for openai.com on daniel-primary-mbp',
			title: 'Rotate OpenAI key',
			detail: 'Password for Personal account'
		}
	});
	expect(visibleText(body)).toBe(
		'for openai.com on daniel-primary-mbp Rotate OpenAI key Password for Personal account'
	);
});

test('PrivateTakeoverDialogRequestSummary shows other request values', () => {
	const { body } = render(PrivateTakeoverDialogRequestSummary, {
		props: {
			site: 'for example.com on work-laptop',
			title: 'Approve deploy',
			detail: 'Password for Work account'
		}
	});
	expect(visibleText(body)).toBe(
		'for example.com on work-laptop Approve deploy Password for Work account'
	);
});
