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

test('the ModelPickerDialog example shows the current model label as its title', () => {
	const { body } = render(PageHeader, { props: examples.ModelPickerDialog });

	expect(visibleText(body)).toBe('Model: Claude · Opus 5.5');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Model: Claude · Opus 5\.5<\/(?:hx-)?h2>/);
	expect(body).toContain('data-variant="model-picker-dialog"');
});

test('the ModelPickerDialog header draws whatever model label it is given', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Model: Codex · GPT-6.1 Terra',
			variant: 'model-picker-dialog',
			onClose: () => undefined
		}
	});

	expect(visibleText(body)).toBe('Model: Codex · GPT-6.1 Terra');
	expect(body).not.toContain('Opus 5.5');
	expect(body).toContain('data-variant="model-picker-dialog"');
});
