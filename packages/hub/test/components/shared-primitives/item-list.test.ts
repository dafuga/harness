import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ItemList from '../../../src/components/shared-primitives/ItemList.svelte';

test('the labeled list renders caller-supplied rows in order', () => {
	const { body } = render(ItemList, {
		props: {
			items: [
				{
					id: 'vault',
					title: 'Vault',
					artboardCount: 0,
					status: { tone: 'success', text: 'approved' }
				},
				{
					id: 'inbox',
					title: 'Inbox',
					artboardCount: 2,
					status: { tone: 'warning', text: 'waiting for review' }
				}
			]
		}
	});

	expect(body).toMatch(/<(?:hx-)?ul\b[^>]*aria-label="Design canvases"/);
	expect(body).toMatch(/Vault[\s\S]+0 artboards[\s\S]+approved[\s\S]+Inbox[\s\S]+2 artboards/);
});
