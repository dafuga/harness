import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReminderMetaTag from '../../../../src/built/components/shared-primitives/ReminderMetaTag.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<[^>]*>/g, '')
		.replace(/&amp;/g, '&')
		.replace(/&middot;/g, '·')
		.trim();
}

describe('ReminderMetaTag', () => {
	it('renders the example label from the design crop', () => {
		const { body } = render(ReminderMetaTag, { props: { text: 'Atlas · Weekly' } });
		expect(visibleText(body)).toBe('Atlas · Weekly');
	});

	it('renders a different label from a second set of props', () => {
		const { body } = render(ReminderMetaTag, { props: { text: 'Due now' } });
		expect(visibleText(body)).toBe('Due now');
	});
});
