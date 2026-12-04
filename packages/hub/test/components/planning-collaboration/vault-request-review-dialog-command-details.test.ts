import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestReviewDialogCommandDetails, {
	example
} from '../../../src/components/planning-collaboration/VaultRequestReviewDialogCommandDetails.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const other = {
	label: 'Show command',
	lines: ['bun', 'run', 'check'],
	directoryLabel: 'Folder',
	directory: '/srv/synthetic/workspace',
	uidLabel: 'Account ID',
	uid: '2002',
	expanded: true
};

test('VaultRequestReviewDialogCommandDetails shows the design example rows', () => {
	const { body } = render(VaultRequestReviewDialogCommandDetails, { props: example });
	expect(visibleText(body)).toBe(
		'Command details git push origin design/j8xn9q-missing-screens Directory /home/harness/projects/harness Linux UID 1001'
	);
});

test('VaultRequestReviewDialogCommandDetails takes its rows from its props', () => {
	const { body } = render(VaultRequestReviewDialogCommandDetails, { props: other });
	expect(visibleText(body)).toBe(
		'Show command bun run check Folder /srv/synthetic/workspace Account ID 2002'
	);
});
