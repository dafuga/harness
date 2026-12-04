import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultImportDialogRequestActions from '../../../src/components/planning-collaboration/VaultImportDialogRequestActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultImportDialogRequestActions shows its design', () => {
	const design = render(VaultImportDialogRequestActions, {
		props: { importLabel: 'Import with Face ID', denyLabel: 'Deny' }
	});
	expect(visibleText(design.body)).toBe('Import with Face ID Deny');

	const synthetic = render(VaultImportDialogRequestActions, {
		props: { importLabel: 'Import with Synthetic Key', denyLabel: 'Decline' }
	});
	expect(visibleText(synthetic.body)).toBe('Import with Synthetic Key Decline');
});
