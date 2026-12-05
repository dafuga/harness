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

test('the game settings variant shows its title and a labelled close tile', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'game-settings-page', title: 'View settings', closeLabel: 'Close' }
	});
	expect(visibleText(body)).toBe('View settings');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>View settings<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('data-variant="game-settings-page"');
	expect(body).toContain('M6 6l12 12M18 6L6 18');
});

test('the game settings variant renders a second, different title and close label from its props', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'game-settings-page', title: 'Art direction', closeLabel: 'Dismiss' }
	});
	expect(visibleText(body)).toBe('Art direction');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('aria-label="Close"');
	expect(body).not.toContain('View settings');
});

test('the GameSettingsPage example reproduces the design header and keeps the earlier examples', () => {
	const { body } = render(PageHeader, { props: examples.GameSettingsPage });
	expect(visibleText(body)).toBe('View settings');
	expect(body).toContain('aria-label="Close"');
	expect(Object.keys(examples)).toContain('PhoneConnectionDialog');
	expect(Object.keys(examples)).toContain('HubAgentsPage');
});
