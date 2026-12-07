import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, {
	examples
} from '../../../../hub/src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Caller-owned content: a snippet that renders the given fixture text. */
const contentSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));

test('CardFrame renders the ProjectGatePage example as a gate frame', () => {
	const { body } = render(CardFrame, { props: examples.ProjectGatePage });
	expect(body).toContain('data-harness-component="card-frame"');
	expect(body).toContain('data-variant="gate"');
	expect(visibleText(body)).toBe(
		'Atlas is locked Sign in with Google Studio Mac unlocks Atlas after your phone approves it.'
	);
});

test('CardFrame gate variant renders a caller snippet exactly once', () => {
	const { body } = render(CardFrame, {
		props: { variant: 'gate', children: contentSnippet('Gate fixture row') }
	});
	expect(body).toContain('data-variant="gate"');
	expect(visibleText(body)).toBe('Gate fixture row');
	expect(body.split('Gate fixture row')).toHaveLength(2);
});
