import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PendingRequestRow from '../../../src/components/shared-primitives/PendingRequestRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PendingRequestRow shows the design request and its time', () => {
	const { body } = render(PendingRequestRow, {
		props: {
			title: 'Sign in to github.com',
			detail: 'Atlas-Mac, tracker item TRK-2041, needs a verification code',
			time: '42s'
		}
	});
	expect(visibleText(body)).toBe(
		'Sign in to github.com Atlas-Mac, tracker item TRK-2041, needs a verification code 42s'
	);
});

test('PendingRequestRow shows other props without fixed content', () => {
	const { body } = render(PendingRequestRow, {
		props: {
			title: 'Approve Bitbucket login',
			detail: 'Build-Mini, tracker item TRK-1190, needs a verification code',
			time: '180s'
		}
	});
	expect(visibleText(body)).toBe(
		'Approve Bitbucket login Build-Mini, tracker item TRK-1190, needs a verification code 180s'
	);
});
