import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultImportDialogServices from '../../../src/components/planning-collaboration/VaultImportDialogServices.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultImportDialogServices shows its design', () => {
	const first = render(VaultImportDialogServices, {
		props: {
			label: 'Services',
			rows: [{ label: 'Service name', value: 'example.com', phoneValue: 'github.com' }]
		}
	});
	expect(visibleText(first.body)).toBe('Services Service name example.com github.com');

	const second = render(VaultImportDialogServices, {
		props: { label: 'Access', rows: [{ label: 'Account', value: 'Studio Mac' }] }
	});
	expect(visibleText(second.body)).toBe('Access Account Studio Mac');
});
