import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader, { example } from '../../../src/components/shared-primitives/PageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PageHeader shows the design text for its example props', () => {
	const { body } = render(PageHeader, { props: example });
	expect(visibleText(body)).toBe('Scheduled tasks 6 upcoming · 5 routines Schedule');
});

test('PageHeader shows other props in the same places', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Approvals',
			summary: '2 waiting · 1 blocked',
			scheduleLabel: 'New request',
			closeLabel: 'Dismiss'
		}
	});
	expect(visibleText(body)).toBe('Approvals 2 waiting · 1 blocked New request');
});
