import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FaceIDImportButton from '../../../src/components/shared-primitives/FaceIDImportButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FaceIDImportButton shows its label from each set of props', () => {
	const first = render(FaceIDImportButton, { props: { label: 'Import with Face ID' } });
	expect(visibleText(first.body)).toBe('Import with Face ID');

	const second = render(FaceIDImportButton, {
		props: { label: 'Import with Face ID (second example)' }
	});
	expect(visibleText(second.body)).toBe('Import with Face ID (second example)');
});
