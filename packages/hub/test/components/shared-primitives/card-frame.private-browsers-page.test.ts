import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, { examples } from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The opening tag of the card frame, where its class and data attributes sit. */
const frameTag = (body: string) =>
	body.match(/<[^>]*data-harness-component="card-frame"[^>]*>/)?.[0] ?? '';

/** Caller-owned content: a snippet that renders the given fixture text. */
const contentSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));

test('CardFrame PrivateBrowsersPage example shows the running session row', () => {
	const { body } = render(CardFrame, { props: examples.PrivateBrowsersPage });
	expect(visibleText(body)).toBe(
		'openai.com - Sign in daniel-primary-mbp Task Rotate OpenAI key live Started 23:41 Open viewer'
	);
	expect(frameTag(body)).toContain('card-frame card');
	expect(frameTag(body)).toContain('data-density="comfortable"');
});

test('CardFrame comfortable density frames other caller content as a row', () => {
	const { body } = render(CardFrame, {
		props: {
			appearance: 'row',
			density: 'comfortable',
			children: contentSnippet('Private browser fixture row')
		}
	});
	expect(visibleText(body)).toBe('Private browser fixture row');
	expect(frameTag(body)).toContain('card-frame row');
	expect(frameTag(body)).toContain('data-density="comfortable"');
});

test('CardFrame without density keeps the frame as before with no density marker', () => {
	const { body } = render(CardFrame, {
		props: { children: contentSnippet('Computer card fixture row') }
	});
	expect(visibleText(body)).toBe('Computer card fixture row');
	expect(frameTag(body)).toContain('card-frame card');
	expect(frameTag(body)).not.toContain('data-density');
});
