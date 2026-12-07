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

test('CardFrame NewDeviceCodePage example frames the pairing code as a filled surface', () => {
	const { body } = render(CardFrame, { props: examples.NewDeviceCodePage });
	expect(visibleText(body)).toBe('482 913');
	expect(frameTag(body)).toContain('card-frame card');
	expect(frameTag(body)).toContain('data-variant="filled"');
});

test('CardFrame filled variant frames other caller content exactly once', () => {
	const { body } = render(CardFrame, {
		props: { variant: 'filled', children: contentSnippet('731 255') }
	});
	expect(visibleText(body)).toBe('731 255');
	expect(body.split('731 255')).toHaveLength(2);
	expect(frameTag(body)).toContain('data-variant="filled"');
});

test('CardFrame without variant keeps the bordered frame with no variant marker', () => {
	const { body } = render(CardFrame, {
		props: { children: contentSnippet('Computer card fixture row') }
	});
	expect(visibleText(body)).toBe('Computer card fixture row');
	expect(frameTag(body)).toContain('card-frame card');
	expect(frameTag(body)).not.toContain('data-variant');
});
