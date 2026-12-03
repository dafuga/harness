import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import NewReminderButton, {
	example
} from '../../../src/components/shared-primitives/NewReminderButton.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('NewReminderButton', () => {
	it('renders the example label as the button text', () => {
		const { body } = render(NewReminderButton, { props: example });
		expect(body).toContain('<button');
		expect(visibleText(body)).toBe('New reminder');
	});

	it('renders a different label passed by the composing part', () => {
		const { body } = render(NewReminderButton, { props: { label: 'Add a reminder' } });
		expect(visibleText(body)).toBe('Add a reminder');
		expect(body).not.toContain('New reminder');
	});
});
