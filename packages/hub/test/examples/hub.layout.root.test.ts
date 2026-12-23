import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import RootLayout from '../../src/routes/+layout.svelte';
import { serverPage } from '../../../engine/src/lib/development-tooling/pageAccess';
import { ssr } from '../../src/routes/+layout';

test('Isolates server rendering by request', async () => {
	expect(ssr).toBe(true);
	const replies = await Promise.all(
		[null, 'one', 'two'].map((actor) =>
			serverPage(
				'plans',
				async () => ({ actor: actor ? { id: actor } : null }),
				async (page) => {
					if (!actor) throw Error('Guest attempted a private read');
					return { granted: true, page, actorId: 'one', snapshot: 'private' };
				}
			)
		)
	);
	expect(replies.map((r) => r.home?.snapshot ?? null)).toEqual([null, 'private', null]);
	recordExampleCases(
		{
			unitId: 'hub.layout.root',
			symbol: 'ssr',
			state: 'isolates-server-rendering',
			evidence: 'examples-cases',
			file: 'isolates-server-rendering.json'
		},
		[{ name: 'Server data belongs to the signed-in account', input: {}, output: true }]
	);
});

test('Renders the page snippet once without a wrapper', () => {
	const children = createRawSnippet(() => ({ render: () => '<p>PAGE_CONTENT</p>' }));
	const html = render(RootLayout, { props: { children, data: { initial: null } } }).body;
	expect(html).toContain('<p>PAGE_CONTENT</p>');
	expect(html).not.toContain('<div');
	expect(html.match(/PAGE_CONTENT/g)).toHaveLength(1);
	recordExampleCases(
		{
			unitId: 'hub.layout.root',
			symbol: '+layout',
			state: 'renders-the-page-snippet-once-without-a-wrapper',
			evidence: 'examples-cases',
			file: 'renders-the-page-snippet-once-without-a-wrapper.json'
		},
		[
			{
				name: 'Renders supplied page markup once',
				input: { page: '<p>PAGE_CONTENT</p>' },
				output: { html: '<p>PAGE_CONTENT</p>', occurrences: 1, wrapper: false }
			}
		]
	);
});
