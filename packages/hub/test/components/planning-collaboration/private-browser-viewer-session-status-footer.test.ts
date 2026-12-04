import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateBrowserViewerSessionStatusFooter from '../../../src/components/planning-collaboration/PrivateBrowserViewerSessionStatusFooter.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateBrowserViewerSessionStatusFooter shows the design status line', () => {
	const { body } = render(PrivateBrowserViewerSessionStatusFooter, {
		props: { text: 'Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key' }
	});
	expect(visibleText(body)).toBe(
		'Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key'
	);
});

test('PrivateBrowserViewerSessionStatusFooter shows different props', () => {
	const { body } = render(PrivateBrowserViewerSessionStatusFooter, {
		props: { text: 'Visible on laptop-2 · idle · no task' }
	});
	expect(visibleText(body)).toBe('Visible on laptop-2 · idle · no task');
});
