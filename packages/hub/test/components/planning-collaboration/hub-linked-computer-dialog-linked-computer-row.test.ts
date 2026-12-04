import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubLinkedComputerDialogLinkedComputerRow from '../../../src/components/planning-collaboration/HubLinkedComputerDialogLinkedComputerRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubLinkedComputerDialogLinkedComputerRow shows its design', () => {
	const online = render(HubLinkedComputerDialogLinkedComputerRow, {
		props: { name: 'Office Mac', status: 'Online', online: true }
	});
	expect(visibleText(online.body)).toBe('Office Mac Online');

	const offline = render(HubLinkedComputerDialogLinkedComputerRow, {
		props: { name: 'Studio Mini', status: 'Offline', online: false }
	});
	expect(visibleText(offline.body)).toBe('Studio Mini Offline');
});
