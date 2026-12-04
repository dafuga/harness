import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SessionRow from '../../../src/components/shared-primitives/SessionRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SessionRow shows its title link and origin for each session', () => {
	const first = render(SessionRow, {
		props: { title: 'Build queue sync', href: '#build-queue', origin: 'Mac mini' }
	});
	expect(visibleText(first.body)).toBe('Build queue sync From Mac mini');

	const second = render(SessionRow, {
		props: { title: 'Nightly check', href: '#nightly', origin: 'NUC' }
	});
	expect(visibleText(second.body)).toBe('Nightly check From NUC');
});
