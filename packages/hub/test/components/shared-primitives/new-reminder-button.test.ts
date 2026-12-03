import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import NewReminderButton from '../../../src/components/shared-primitives/NewReminderButton.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('NewReminderButton', () => {
	it('renders the label it is given', () => {
		const { body } = render(NewReminderButton, {
			props: { label: 'New reminder' }
		});

		expect(visibleText(body)).toBe('New reminder');
		expect(body).toContain('<button');
	});

	it('renders a different label from different props', () => {
		const { body } = render(NewReminderButton, {
			props: { label: 'Add follow-up' }
		});

		expect(visibleText(body)).toBe('Add follow-up');
		expect(visibleText(body)).not.toContain('New reminder');
	});
});
