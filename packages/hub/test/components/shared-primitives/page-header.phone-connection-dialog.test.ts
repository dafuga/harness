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

test('the phone connection variant shows its title and a labelled close button', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'phone-connection-dialog', title: 'Connection', closeLabel: 'Close' }
	});
	expect(visibleText(body)).toBe('Connection');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Connection<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('data-variant="phone-connection-dialog"');
});

test('the phone connection variant renders a second, different title and close label from its props', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'phone-connection-dialog', title: 'Pairing', closeLabel: 'Dismiss' }
	});
	expect(visibleText(body)).toBe('Pairing');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('aria-label="Close"');
});

test('the PhoneConnectionDialog example reproduces the design header and keeps the earlier examples', () => {
	const { body } = render(PageHeader, { props: examples.PhoneConnectionDialog });
	expect(visibleText(body)).toBe('Connection');
	expect(body).toContain('aria-label="Close"');
	expect(Object.keys(examples)).toContain('HubAgentsPage');
});
