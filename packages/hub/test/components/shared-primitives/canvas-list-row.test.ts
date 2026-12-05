import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CanvasListRow from '../../../src/components/shared-primitives/CanvasListRow.svelte';

test('a canvas row is a button with its title, singular artboard count and status', () => {
	const { body } = render(CanvasListRow, {
		props: {
			item: {
				id: 'models',
				title: 'Model picker',
				artboardCount: 1,
				status: { tone: 'error', text: 'redraw requested' }
			}
		}
	});

	expect(body).toMatch(/<(?:hx-)?button\b[^>]*type="button"/);
	expect(body).toContain('Model picker');
	expect(body).toMatch(/>1 artboard</);
	expect(body).toContain('redraw requested');
});
