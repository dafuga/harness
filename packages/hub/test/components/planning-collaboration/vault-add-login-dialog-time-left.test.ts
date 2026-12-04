import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultAddLoginDialogTimeLeft from '../../../src/components/planning-collaboration/VaultAddLoginDialogTimeLeft.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultAddLoginDialogTimeLeft shows its design', () => {
	const { body } = render(VaultAddLoginDialogTimeLeft, {
		props: { label: 'Time left', text: '45s' }
	});
	expect(visibleText(body)).toBe('Time left 45s');
});

test('VaultAddLoginDialogTimeLeft shows the props it is given', () => {
	const { body } = render(VaultAddLoginDialogTimeLeft, {
		props: { label: 'Expires in', text: '12s' }
	});
	expect(visibleText(body)).toBe('Expires in 12s');
});
