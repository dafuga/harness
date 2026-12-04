import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewProjectDialogConnectedAccountNote from '../../../src/components/planning-collaboration/HubNewProjectDialogConnectedAccountNote.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewProjectDialogConnectedAccountNote shows the connected account text it is given', () => {
	const design = render(HubNewProjectDialogConnectedAccountNote, {
		props: {
			text: 'Connected as ada-example. The server checks again that you administer the repository.'
		}
	});
	expect(visibleText(design.body)).toBe(
		'Connected as ada-example. The server checks again that you administer the repository.'
	);

	const other = render(HubNewProjectDialogConnectedAccountNote, {
		props: {
			text: 'Connected as grace-sample. The server checks again that you administer the repository.'
		}
	});
	expect(visibleText(other.body)).toBe(
		'Connected as grace-sample. The server checks again that you administer the repository.'
	);
});
