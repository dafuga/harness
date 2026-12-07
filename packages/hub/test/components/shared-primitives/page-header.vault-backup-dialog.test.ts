import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const customClose = createRawSnippet(() => ({
	render: () => '<button type="button" aria-label="Dismiss backup">Dismiss</button>'
}));

test('the VaultBackupDialog example reproduces the approved heading, subtitle, and Close control', () => {
	const { body } = render(PageHeader, { props: examples.VaultBackupDialog });

	expect(visibleText(body)).toBe(
		'Export vault backup Atlas vault, encrypted to the recovery device you choose.'
	);
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Export vault backup<\/(?:hx-)?h2>/);
	expect(body).toContain('data-variant="vault-backup-dialog"');
	expect(body).toContain('class="vault-backup-close"');
	expect(body).toContain('aria-label="Close"');
	expect(Object.keys(examples)).toContain('HubAgentsPage');
});

test('the vault-backup-dialog variant renders custom title, subtitle, and close label from props', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Export personal backup',
			subtitle: 'Personal vault, encrypted to Studio Mac.',
			closeLabel: 'Dismiss dialog',
			variant: 'vault-backup-dialog',
			onClose: () => undefined
		}
	});

	expect(visibleText(body)).toBe('Export personal backup Personal vault, encrypted to Studio Mac.');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Export personal backup<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Dismiss dialog"');
	expect(body).not.toContain('Atlas vault');
	expect(body).not.toContain('aria-label="Close"');
});

test('the vault-backup-dialog variant accepts caller-supplied actions instead of the default Close button', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Export vault backup',
			subtitle: 'Atlas vault, encrypted to the recovery device you choose.',
			variant: 'vault-backup-dialog',
			actions: customClose
		}
	});

	expect(visibleText(body)).toBe(
		'Export vault backup Atlas vault, encrypted to the recovery device you choose. Dismiss'
	);
	expect(body).toContain('aria-label="Dismiss backup"');
	expect(body).not.toContain('vault-backup-close');
});
