import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, {
	example,
	HubAboutPage,
	HubSettingsHomePage,
	NewDeviceCodePage
} from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Caller-owned content: a snippet that renders the given fixture text. */
const contentSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));

test('CardFrame renders its neutral example as an empty frame', () => {
	const { body } = render(CardFrame, { props: example });
	expect(body).toContain('data-harness-component="card-frame"');
	expect(visibleText(body)).toBe('');
});

test('CardFrame renders the first caller snippet exactly once', () => {
	const { body } = render(CardFrame, {
		props: { children: contentSnippet('Computer card fixture row') }
	});
	expect(visibleText(body)).toBe('Computer card fixture row');
	expect(body.split('Computer card fixture row')).toHaveLength(2);
});

test('CardFrame renders a different caller snippet exactly once', () => {
	const { body } = render(CardFrame, {
		props: { children: contentSnippet('Private browser fixture row') }
	});
	expect(visibleText(body)).toBe('Private browser fixture row');
	expect(body.split('Private browser fixture row')).toHaveLength(2);
});

test('CardFrame applies the phone and row appearance variants', () => {
	const phone = render(CardFrame, { props: { appearance: 'phone' } });
	expect(phone.body).toContain('card-frame phone');
	const row = render(CardFrame, { props: { appearance: 'row' } });
	expect(row.body).toContain('card-frame row');
});

test('CardFrame applies the named settings, about and new-device-code variants', () => {
	for (const appearance of ['settings', 'about', 'new-device-code'] as const) {
		const { body } = render(CardFrame, { props: { appearance } });
		expect(body).toContain(`card-frame ${appearance}`);
	}
});

test('CardFrame page examples render their named variant frames', () => {
	const pages = [
		{ props: HubSettingsHomePage, appearance: 'settings' },
		{ props: HubAboutPage, appearance: 'about' },
		{ props: NewDeviceCodePage, appearance: 'new-device-code' }
	];
	for (const { props, appearance } of pages) {
		const { body } = render(CardFrame, { props });
		expect(body).toContain(`card-frame ${appearance}`);
	}
});

test('CardFrame passes caller content through the settings variant exactly once', () => {
	const { body } = render(CardFrame, {
		props: { appearance: 'settings', children: contentSnippet('Settings account row') }
	});
	expect(body).toContain('card-frame settings');
	expect(visibleText(body)).toBe('Settings account row');
	expect(body.split('Settings account row')).toHaveLength(2);
});
