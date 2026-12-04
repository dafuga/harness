import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailList, { example } from '../../../src/components/shared-primitives/DetailList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();

const other = {
	rows: [
		{ label: 'Broker', value: 'Zenith-PC', note: '' },
		{ label: 'Service', value: 'example.org', note: '' },
		{ label: 'Action', value: 'Sign out', note: '' },
		{ label: 'Account', value: 'sam@example', note: "Comes from the vault item 'Example'." },
		{ label: 'Tracker item', value: 'TRK-0007', note: '' },
		{ label: 'Session', value: 's-0a1b', note: '' }
	]
};

test('DetailList shows the design rows with the design example props', () => {
	const { body } = render(DetailList, { props: example });
	const text = visibleText(body);
	for (const fragment of [
		'Broker',
		'Atlas-Mac',
		'Service',
		'github.com',
		'Action',
		'Sign in',
		'Account',
		'daniel@github',
		"Comes from the vault item 'GitHub'.",
		'Tracker item',
		'TRK-2041',
		'Session',
		's-7f3a'
	]) {
		expect(text).toContain(fragment);
	}
});

test('DetailList shows other props passed in by the composing part', () => {
	const { body } = render(DetailList, { props: other });
	const text = visibleText(body);
	for (const fragment of [
		'Zenith-PC',
		'example.org',
		'Sign out',
		'sam@example',
		"Comes from the vault item 'Example'.",
		'TRK-0007',
		's-0a1b'
	]) {
		expect(text).toContain(fragment);
	}
	expect(text).not.toContain('Atlas-Mac');
});
