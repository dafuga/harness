import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ReminderMetaTag from '../../../src/components/shared-primitives/ReminderMetaTag.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/g, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('ReminderMetaTag', () => {
	it('shows the label for the Atlas · Weekly example', () => {
		const { body } = render(ReminderMetaTag, { props: { label: 'Atlas · Weekly' } });
		expect(visibleText(body)).toBe('Atlas · Weekly');
	});

	it('shows a different label such as Due now', () => {
		const { body } = render(ReminderMetaTag, { props: { label: 'Due now' } });
		expect(visibleText(body)).toBe('Due now');
	});
});
