import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabelValuePair from '../../../src/components/shared-primitives/LabelValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the detail variant shows the broker label above its value', () => {
	const broker = render(LabelValuePair, {
		props: { label: 'Broker', value: 'Atlas-Mac', variant: 'detail' }
	});
	expect(visibleText(broker.body)).toBe('Broker Atlas-Mac');
	expect(broker.body).toContain('data-variant="detail"');
});

test('the detail variant takes its label and value from its props', () => {
	const service = render(LabelValuePair, {
		props: { label: 'Service', value: 'OpenAI API', variant: 'detail' }
	});
	expect(visibleText(service.body)).toBe('Service OpenAI API');
	expect(service.body).toContain('data-variant="detail"');
});
